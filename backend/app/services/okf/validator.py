import re
from dataclasses import dataclass, field
from typing import Dict, List
from app.schemas.okf import OKFBundleExtractionResult, OKFConceptSchema, OKFRelationSchema

VALID_CONCEPT_TYPES = {"entity", "architecture", "mechanism", "limitation", "theory"}
VALID_RELATION_TYPES = {"relates_to", "depends_on", "contradicts", "subconcept_of", "applies_to", "same_as"}
KEBAB_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")


@dataclass
class OKFValidationReport:
    is_valid: bool
    bundle: OKFBundleExtractionResult
    relation_statuses: Dict[tuple[str, str, str], str] = field(default_factory=dict)
    warnings: List[str] = field(default_factory=list)
    errors: List[str] = field(default_factory=list)


def _normalize_kebab(raw: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", (raw or "").lower()).strip("-")


def _has_lexical_grounding(text_terms: str, corpus_lower: str) -> bool:
    """Checks whether significant terms from a concept/relation appear in the source corpus."""
    if not corpus_lower:
        return False
    words = [w for w in re.findall(r"[a-z0-9]+", text_terms.lower()) if len(w) >= 4]
    if not words:
        return False
    hits = sum(1 for w in set(words) if w in corpus_lower)
    return hits >= 1


def validate_okf_bundle(
    bundle: OKFBundleExtractionResult,
    source_corpus: str = "",
) -> OKFValidationReport:
    """Validates an extracted OKF bundle against structural and evidence-grounding rules."""
    warnings: List[str] = []
    errors: List[str] = []
    corpus_lower = (source_corpus or "").lower()

    if not bundle.concepts:
        return OKFValidationReport(
            is_valid=False,
            bundle=bundle,
            warnings=["Bundle contains no extracted concepts."],
            errors=[],
        )

    cleaned_concepts: List[OKFConceptSchema] = []
    valid_ids: set[str] = set()

    # Pass 1: Validate concepts & deduplicate identifiers
    for concept in bundle.concepts:
        cid = concept.identifier.strip()
        if not KEBAB_RE.match(cid):
            fixed = _normalize_kebab(cid or concept.title)
            if not fixed:
                errors.append(f"Dropped concept with invalid identifier: {cid!r}")
                continue
            warnings.append(f"Normalized identifier {cid!r} -> {fixed!r}")
            cid = fixed

        if cid in valid_ids:
            warnings.append(f"Dropped duplicate concept identifier: {cid!r}")
            continue

        title = (concept.title or "").strip()
        description = (concept.description or "").strip()
        if not title or not description:
            errors.append(f"Dropped concept '{cid}' missing title or description.")
            continue

        ctype = (concept.concept_type or "entity").strip().lower()
        if ctype not in VALID_CONCEPT_TYPES:
            warnings.append(f"Concept '{cid}' unknown type {ctype!r}; normalized to 'entity'.")
            ctype = "entity"

        # Evidence grounding warning if title/description share no meaningful words with corpus
        if corpus_lower and not _has_lexical_grounding(f"{title} {cid.replace('-', ' ')}", corpus_lower):
            warnings.append(f"Concept '{cid}' title has weak lexical grounding in source corpus.")

        valid_ids.add(cid)
        cleaned_concepts.append(
            OKFConceptSchema(
                identifier=cid,
                title=title,
                concept_type=ctype,
                description=description,
                key_facts=[str(f).strip() for f in concept.key_facts if str(f).strip()],
                limitations=[str(l).strip() for l in concept.limitations if str(l).strip()],
                provenance_source_ids=[str(s).strip() for s in concept.provenance_source_ids if str(s).strip()],
                confidence_score=(
                    max(0.0, min(1.0, float(concept.confidence_score)))
                    if concept.confidence_score is not None
                    else None
                ),
                relations=concept.relations,
            )
        )

    # Pass 2: Validate relations (no dead links, no self-loops, valid types, grounding check)
    relation_statuses: Dict[tuple[str, str, str], str] = {}
    seen_edges: set[tuple[str, str, str]] = set()

    for concept in cleaned_concepts:
        valid_rels: List[OKFRelationSchema] = []
        for rel in concept.relations:
            src = concept.identifier
            tgt = _normalize_kebab(rel.target_identifier)
            rtype = (rel.relation_type or "relates_to").strip().lower()

            if tgt not in valid_ids:
                warnings.append(f"Dropped dangling relation {src} -> {tgt} (target missing).")
                continue
            if src == tgt:
                warnings.append(f"Dropped self-loop relation on '{src}'.")
                continue
            if rtype not in VALID_RELATION_TYPES:
                warnings.append(f"Relation {src}->{tgt} unknown type {rtype!r}; normalized to 'relates_to'.")
                rtype = "relates_to"

            edge_key = (src, tgt, rtype)
            if edge_key in seen_edges:
                continue
            seen_edges.add(edge_key)

            desc = (rel.description or "").strip() or None
            if corpus_lower and desc and _has_lexical_grounding(desc, corpus_lower):
                status = "validated"
            elif corpus_lower and _has_lexical_grounding(f"{src.replace('-', ' ')} {tgt.replace('-', ' ')}", corpus_lower):
                status = "weak_evidence"
            else:
                status = "unvalidated"

            relation_statuses[edge_key] = status
            valid_rels.append(
                OKFRelationSchema(
                    source_identifier=src,
                    target_identifier=tgt,
                    relation_type=rtype,
                    description=desc,
                    weight=float(rel.weight) if rel.weight is not None else 1.0,
                )
            )
        concept.relations = valid_rels

    validated_bundle = OKFBundleExtractionResult(
        bundle_name=bundle.bundle_name.strip() or "Knowledge Bundle",
        summary=bundle.summary.strip() or "",
        concepts=cleaned_concepts,
        extracted_at=bundle.extracted_at,
    )

    is_valid = len(cleaned_concepts) > 0 and len(errors) == 0
    return OKFValidationReport(
        is_valid=is_valid,
        bundle=validated_bundle,
        relation_statuses=relation_statuses,
        warnings=warnings,
        errors=errors,
    )
