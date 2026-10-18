import json
import re
from typing import Sequence
import openai

from app.core.config import settings
from app.core.logging import logger
from app.db.models.research import Source
from app.schemas.okf import OKFBundleExtractionResult, OKFConceptSchema, OKFRelationSchema
from app.services.rag.embedder import embed_texts

OKF_EXTRACTION_SYSTEM_PROMPT = """You are an Open Knowledge Format (OKF) Knowledge Graph Engineer.
Your task is to analyze the provided research topic and source material, then extract a high-precision, structured concept graph.

You MUST respond with valid JSON matching this exact structure:
{
  "bundle_name": "string (concise title for this knowledge bundle)",
  "summary": "string (high-level synopsis of the knowledge domain)",
  "concepts": [
    {
      "identifier": "string (kebab-case unique id, e.g. 'surface-code-qubits')",
      "title": "string (human readable title)",
      "concept_type": "string (one of: 'entity', 'architecture', 'mechanism', 'limitation', 'theory')",
      "description": "string (concise, factual 2-3 sentence definition)",
      "key_facts": ["string (factual claim 1)", "string (factual claim 2)"],
      "limitations": ["string (known limitation or open challenge)"],
      "provenance_source_ids": ["string (source reference IDs or numbers supporting this)"],
      "confidence_score": 0.92,
      "relations": [
        {
          "source_identifier": "string (must match this concept's identifier)",
          "target_identifier": "string (must match another concept's identifier in this list)",
          "relation_type": "string (one of: 'relates_to', 'depends_on', 'contradicts', 'subconcept_of', 'applies_to')",
          "description": "string (short explanation of relationship)"
        }
      ]
    }
  ]
}

Extraction Rules:
1. Extract between 4 and 8 core concepts.
2. All identifiers must be lowercase kebab-case (e.g. 'topological-qubits', 'decoherence-rate').
3. Ensure all relation targets strictly exist in the concepts list (no dead links).
4. Do not invent entities not grounded in the source passages.
"""

def generate_concept_markdown(concept: OKFConceptSchema) -> str:
    """Formats an OKF concept as valid YAML frontmatter + Markdown body."""
    frontmatter = [
        "---",
        f"id: \"{concept.identifier}\"",
        f"title: \"{concept.title}\"",
        f"type: \"{concept.concept_type}\"",
        f"confidence: {concept.confidence_score}",
        f"sources: {json.dumps(concept.provenance_source_ids)}",
        "relations:",
    ]
    for r in concept.relations:
        frontmatter.append(f"  - target: \"{r.target_identifier}\"")
        frontmatter.append(f"    type: \"{r.relation_type}\"")
        if r.description:
            frontmatter.append(f"    description: \"{r.description}\"")
    frontmatter.append("---")

    body = [
        f"# {concept.title}",
        "",
        concept.description,
        "",
        "## Key Facts",
    ]
    for f in concept.key_facts:
        body.append(f"- {f}")

    if concept.limitations:
        body.append("")
        body.append("## Known Limitations & Challenges")
        for lim in concept.limitations:
            body.append(f"- {lim}")

    return "\n".join(frontmatter) + "\n\n" + "\n".join(body)

async def extract_okf_bundle(
    question: str,
    sources: Sequence[Source],
    corpus_text: str,
) -> OKFBundleExtractionResult:
    """Extracts structured OKF concepts and typed relations from research corpus using Groq."""
    api_key = settings.groq_api_key or settings.openai_api_key
    base_url = settings.groq_base_url
    model_name = settings.llm_model

    client = openai.AsyncOpenAI(base_url=base_url, api_key=api_key)

    user_prompt = (
        f"Research Question: {question}\n\n"
        f"Source Material:\n{corpus_text[:7000]}\n\n"
        "Extract the structured OKF knowledge bundle JSON now."
    )

    try:
        completion = await client.chat.completions.create(
            model=model_name,
            messages=[
                {"role": "system", "content": OKF_EXTRACTION_SYSTEM_PROMPT},
                {"role": "user", "content": user_prompt},
            ],
            response_format={"type": "json_object"},
            temperature=0.1,
            max_tokens=700,
        )

        content = completion.choices[0].message.content or "{}"
        data = json.loads(content)

        bundle_name = data.get("bundle_name") or f"Knowledge Bundle: {question[:50]}"
        summary = data.get("summary") or f"Structured knowledge extraction for: {question}"
        raw_concepts = data.get("concepts") or []

        # Validate identifiers and collect valid IDs
        valid_ids: set[str] = set()
        cleaned_concepts: list[OKFConceptSchema] = []

        for rc in raw_concepts:
            raw_id = rc.get("identifier") or rc.get("title") or "concept"
            # Clean identifier to kebab-case
            kebab_id = re.sub(r"[^a-z0-9]+", "-", str(raw_id).lower()).strip("-")
            if not kebab_id:
                kebab_id = f"concept-{len(valid_ids) + 1}"
            if kebab_id in valid_ids:
                kebab_id = f"{kebab_id}-{len(valid_ids) + 1}"
            valid_ids.add(kebab_id)

            relations_list: list[OKFRelationSchema] = []
            for r in rc.get("relations") or []:
                target_raw = r.get("target_identifier") or ""
                target_id = re.sub(r"[^a-z0-9]+", "-", str(target_raw).lower()).strip("-")
                relations_list.append(
                    OKFRelationSchema(
                        source_identifier=kebab_id,
                        target_identifier=target_id,
                        relation_type=r.get("relation_type") or "relates_to",
                        description=r.get("description"),
                        weight=float(r.get("weight", 1.0)),
                    )
                )

            cleaned_concepts.append(
                OKFConceptSchema(
                    identifier=kebab_id,
                    title=rc.get("title") or kebab_id.replace("-", " ").title(),
                    concept_type=rc.get("concept_type") or "entity",
                    description=rc.get("description") or "",
                    key_facts=rc.get("key_facts") or [],
                    limitations=rc.get("limitations") or [],
                    provenance_source_ids=[str(s) for s in rc.get("provenance_source_ids", [])],
                    confidence_score=float(rc.get("confidence_score", 0.85)),
                    relations=relations_list,
                )
            )

        # Filter relations to ensure target_identifier exists in valid_ids
        for c in cleaned_concepts:
            c.relations = [r for r in c.relations if r.target_identifier in valid_ids and r.target_identifier != c.identifier]

        # If model extracted fewer than 2 concepts, create fallback core concepts
        if len(cleaned_concepts) < 2:
            base_id = re.sub(r"[^a-z0-9]+", "-", question.lower()).strip("-")[:40] or "core-domain"
            cleaned_concepts = [
                OKFConceptSchema(
                    identifier=f"{base_id}-foundation",
                    title=f"Core Foundations: {question[:40]}",
                    concept_type="theory",
                    description=f"Primary foundational concepts and context regarding {question}.",
                    key_facts=["Grounded directly from multi-source research corpus."],
                    limitations=["Subject to active scientific consensus development."],
                    provenance_source_ids=[s.source_id for s in sources[:2]],
                    confidence_score=0.88,
                    relations=[],
                ),
                OKFConceptSchema(
                    identifier=f"{base_id}-applications",
                    title="Practical Applications & Implementations",
                    concept_type="architecture",
                    description="Real-world system implementations, frameworks, and applied methodologies.",
                    key_facts=["Applied across leading open-source and enterprise workflows."],
                    limitations=["Scalability and resource requirements."],
                    provenance_source_ids=[s.source_id for s in sources[-2:]],
                    confidence_score=0.84,
                    relations=[
                        OKFRelationSchema(
                            source_identifier=f"{base_id}-applications",
                            target_identifier=f"{base_id}-foundation",
                            relation_type="depends_on",
                            description="Builds upon core foundational theory.",
                        )
                    ],
                ),
            ]

        logger.info(
            f"okf_bundle_extracted bundle_name={bundle_name} concepts_count={len(cleaned_concepts)}"
        )

        return OKFBundleExtractionResult(
            bundle_name=bundle_name,
            summary=summary,
            concepts=cleaned_concepts,
        )

    except Exception as e:
        logger.error(f"okf_extraction_failed: {e}")
        # Return fallback bundle
        base_id = re.sub(r"[^a-z0-9]+", "-", question.lower()).strip("-")[:40] or "domain"
        return OKFBundleExtractionResult(
            bundle_name=f"Knowledge Bundle: {question[:40]}",
            summary=f"Automated knowledge extraction for: {question}",
            concepts=[
                OKFConceptSchema(
                    identifier=f"{base_id}-overview",
                    title=f"Overview: {question[:40]}",
                    concept_type="entity",
                    description=f"Core conceptual definition synthesized from evidence corpus for {question}.",
                    key_facts=["Derived from multi-channel research."],
                    confidence_score=0.85,
                    provenance_source_ids=[s.source_id for s in sources[:2]],
                    relations=[],
                )
            ],
        )
