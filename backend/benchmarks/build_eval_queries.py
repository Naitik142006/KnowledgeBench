"""Generates backend/benchmarks/eval_queries_v1.json with independently verified,
paper-grounded ground-truth chunk IDs and graded relevance (2=core, 1=supporting).

All chunk UUIDs are resolved programmatically from (arxiv_id, chunk_index) in
corpus_manifest.json and asserted to exist in bench_corpus.db. Zero retrieval
output is ever consulted when constructing ground truth.
"""
from __future__ import annotations

import json
import sqlite3
import uuid
from pathlib import Path

BASE = Path(__file__).resolve().parent
MANIFEST_PATH = BASE / "corpus_manifest.json"
DB_PATH = BASE / "bench_corpus.db"
OUT_PATH = BASE / "eval_queries_v1.json"

# Format: id, category, scope ('single_paper' | 'cross_paper'), question,
#         evidence: list of (arxiv_id, chunk_index, grade)  grade: 2=direct core, 1=supporting
RAW_QUERIES = [
    # --- 5 Direct Factual ---
    (
        "df_01", "direct_factual", "single_paper",
        "Which public test ledger and underlying technology does the DID and Verifiable Credential AI agent prototype use?",
        [("2511.02841v2", 19, 2)],
    ),
    (
        "df_02", "direct_factual", "single_paper",
        "In the MultiHop-RAG dataset, approximately what percentages of queries require two, three, or four pieces of evidence?",
        [("2401.15391v1", 17, 2)],
    ),
    (
        "df_03", "direct_factual", "single_paper",
        "Which ProbDreamer configuration achieved the best performance on MPE SimpleTag, and what were its particle count K and beam count N?",
        [("2603.04715v1", 7, 2)],
    ),
    (
        "df_04", "direct_factual", "single_paper",
        "What function signature defines the data verifier that authorizes merging an agent branch in the Bauplan lakehouse prototype?",
        [("2510.09567v1", 12, 2)],
    ),
    (
        "df_05", "direct_factual", "single_paper",
        "What two quantities does differential retention report separately when evaluating continual adaptation of world models?",
        [("2610.03713v2", 1, 2), ("2610.03713v2", 13, 1)],
    ),

    # --- 5 Semantic (paraphrased, low lexical overlap) ---
    (
        "sem_01", "semantic", "single_paper",
        "Why does a conventional single-Gaussian dreamer hesitate briefly instead of committing to an evasive maneuver?",
        [("2603.04715v1", 8, 2), ("2603.04715v1", 2, 1)],
    ),
    (
        "sem_02", "semantic", "single_paper",
        "How can an adapting world model pass physics consistency checks and quickly update a relocated item yet still suffer a hidden regression?",
        [("2610.03713v2", 40, 2), ("2610.03713v2", 12, 1)],
    ),
    (
        "sem_03", "semantic", "single_paper",
        "Why do strict prompt-size budgets expose weaknesses in similarity-only search on complex questions?",
        [("2401.15391v1", 20, 2), ("2401.15391v1", 4, 1)],
    ),
    (
        "sem_04", "semantic", "single_paper",
        "How do isolated copy-on-write workspaces protect live analytics tables during automated pipeline repair attempts?",
        [("2510.09567v1", 7, 2), ("2510.09567v1", 8, 2), ("2510.09567v1", 6, 1)],
    ),
    (
        "sem_05", "semantic", "single_paper",
        "What unintended mutations can occur when a language model directly handles structured cryptographic identity payloads?",
        [("2511.02841v2", 23, 2)],
    ),

    # --- 10 Relationship-based ---
    (
        "rel_01", "relationship", "single_paper",
        "How are the posterior encoder and the prior trained relative to each other in ProbDreamer?",
        [("2603.04715v1", 4, 2), ("2603.04715v1", 6, 2)],
    ),
    (
        "rel_02", "relationship", "single_paper",
        "How does ensemble disagreement connect to the free-energy curiosity term in ProbDreamer, and what happened when it collapsed?",
        [("2603.04715v1", 5, 2), ("2603.04715v1", 10, 2)],
    ),
    (
        "rel_03", "relationship", "single_paper",
        "How does the invariance timescale strata table connect to held-out regression probes for measuring invariant retention?",
        [("2610.03713v2", 7, 2), ("2610.03713v2", 12, 2), ("2610.03713v2", 35, 1)],
    ),
    (
        "rel_04", "relationship", "single_paper",
        "Why do standard continual-learning forgetting metrics misclassify correct revision in non-stationary world models?",
        [("2610.03713v2", 10, 2), ("2610.03713v2", 13, 2), ("2610.03713v2", 1, 1)],
    ),
    (
        "rel_05", "relationship", "single_paper",
        "How do bridge-entities and bridge-topics connect separate claims when constructing multi-hop benchmark questions?",
        [("2401.15391v1", 13, 2), ("2401.15391v1", 14, 2)],
    ),
    (
        "rel_06", "relationship", "single_paper",
        "How does LLM generation accuracy compare between open-source models and GPT-4 when given ground-truth evidence, and what affects temporal queries?",
        [("2401.15391v1", 23, 2), ("2401.15391v1", 24, 2)],
    ),
    (
        "rel_07", "relationship", "single_paper",
        "How do knowledge graphs complement LLMs to track evolving user beliefs and support context-aware cognitive augmentation?",
        [("2504.13684v1", 7, 2), ("2504.13684v1", 17, 2), ("2504.13684v1", 18, 1)],
    ),
    (
        "rel_08", "relationship", "single_paper",
        "How do Git-for-Data branches, immutability, and merge permissions work together to guarantee transactionality and reversibility?",
        [("2510.09567v1", 8, 2), ("2510.09567v1", 9, 2), ("2510.09567v1", 11, 2)],
    ),
    (
        "rel_09", "relationship", "single_paper",
        "How do a digital wallet, ledger-anchored DIDs, and off-ledger Verifiable Credentials interact across issuer, holder, and verifier roles?",
        [("2511.02841v2", 5, 2), ("2511.02841v2", 7, 2), ("2511.02841v2", 12, 2)],
    ),
    (
        "rel_10", "relationship", "single_paper",
        "How does integrating the DIF presentation proof protocol into A2A relate to cross-domain verification of role credentials (rVCs)?",
        [("2511.02841v2", 11, 2), ("2511.02841v2", 15, 2)],
    ),

    # --- 8 Multi-hop (4 intra-paper + 4 cross-paper) ---
    (
        "mh_01", "multi_hop", "single_paper",
        "Which latent imagination modifications were introduced to solve multimodal averaging in ProbDreamer, and why did high particle counts and latent beam search degrade performance?",
        [("2603.04715v1", 2, 2), ("2603.04715v1", 7, 1), ("2603.04715v1", 9, 2)],
    ),
    (
        "mh_02", "multi_hop", "single_paper",
        "What two explanations exist when a world model performs worse on previously seen data, and how does differential retention separate them without collapsing into a single score?",
        [("2610.03713v2", 5, 2), ("2610.03713v2", 12, 2), ("2610.03713v2", 13, 2)],
    ),
    (
        "mh_03", "multi_hop", "single_paper",
        "How does the Bauplan self-repairing pipeline agent combine DAG pipeline definitions, MCP tools inside smolagents, and an outer-loop deterministic verifier?",
        [("2510.09567v1", 4, 2), ("2510.09567v1", 12, 2), ("2510.09567v1", 13, 2), ("2510.09567v1", 14, 1)],
    ),
    (
        "mh_04", "multi_hop", "single_paper",
        "How do bootstrap credentials (bVCs) enable freshly deployed agents to obtain role credentials (rVCs), and what two roots of trust are required for cross-domain authentication?",
        [("2511.02841v2", 13, 2), ("2511.02841v2", 15, 1), ("2511.02841v2", 27, 2)],
    ),
    (
        "mh_05", "multi_hop", "cross_paper",
        "Compare how the two world-model papers identify failure modes: ensemble collapse during imagined rollouts versus damaged invariants during continual adaptation.",
        [("2603.04715v1", 5, 1), ("2603.04715v1", 10, 2), ("2610.03713v2", 12, 2), ("2610.03713v2", 13, 1)],
    ),
    (
        "mh_06", "multi_hop", "cross_paper",
        "How can structured knowledge graphs and bridge-entity linking address limitations of single-passage similarity retrieval for evolving multi-hop reasoning?",
        [("2401.15391v1", 4, 2), ("2401.15391v1", 13, 2), ("2504.13684v1", 7, 2), ("2504.13684v1", 18, 1)],
    ),
    (
        "mh_07", "multi_hop", "cross_paper",
        "Why do both AI agent papers move critical safety and verification logic out of the LLM into deterministic components such as branch verifiers or VC/VP routers?",
        [("2510.09567v1", 11, 1), ("2510.09567v1", 12, 2), ("2510.09567v1", 14, 1), ("2511.02841v2", 28, 1), ("2511.02841v2", 29, 2)],
    ),
    (
        "mh_08", "multi_hop", "cross_paper",
        "What reliability weaknesses do both MultiHop-RAG temporal reasoning experiments and A2A agent attestation benchmarks expose in current LLMs?",
        [("2401.15391v1", 9, 1), ("2401.15391v1", 24, 2), ("2511.02841v2", 21, 1), ("2511.02841v2", 23, 2)],
    ),
]


def main() -> None:
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    by_key = {(c["arxiv_id"], c["chunk_index"]): c for c in manifest["chunks_index"]}
    paper_by_arxiv = {p["arxiv_id"]: p for p in manifest["papers"]}

    conn = sqlite3.connect(str(DB_PATH))
    db_chunk_ids = {str(uuid.UUID(row[0])) for row in conn.execute("SELECT id FROM document_chunks").fetchall()}
    conn.close()

    queries = []
    for qid, category, scope, question, evidence in RAW_QUERIES:
        chunk_ids = []
        chunk_grades = {}
        doc_grades: dict[str, int] = {}
        doc_ids_ordered: list[str] = []
        evidence_refs = []

        for aid, cidx, grade in evidence:
            c = by_key.get((aid, cidx))
            if not c:
                raise KeyError(f"Missing chunk ({aid}, {cidx}) for {qid}")
            cid = c["chunk_id"]
            if cid not in db_chunk_ids:
                raise AssertionError(f"Chunk {cid} not found in bench_corpus.db!")
            did = paper_by_arxiv[aid]["document_id"]
            chunk_ids.append(cid)
            chunk_grades[cid] = grade
            if did not in doc_ids_ordered:
                doc_ids_ordered.append(did)
            doc_grades[did] = max(doc_grades.get(did, 0), grade)
            evidence_refs.append({
                "arxiv_id": aid,
                "chunk_index": cidx,
                "page_number": c["page_number"],
                "chunk_id": cid,
                "document_id": did,
                "grade": grade,
            })

        # Combine chunk grades and doc grades in one dict (UUIDs are distinct)
        combined_grades = {**doc_grades, **chunk_grades}
        queries.append({
            "id": qid,
            "category": category,
            "scope": scope,
            "question": question,
            "relevant_document_ids": doc_ids_ordered,
            "relevant_chunk_ids": chunk_ids,
            "relevance_grades": combined_grades,
            "evidence_refs": evidence_refs,
        })

    payload = {
        "version": "1.0",
        "corpus_papers": 6,
        "corpus_chunks": len(manifest["chunks_index"]),
        "total_queries": len(queries),
        "category_counts": {
            cat: sum(1 for q in queries if q["category"] == cat)
            for cat in ["direct_factual", "semantic", "relationship", "multi_hop"]
        },
        "scope_counts": {
            sc: sum(1 for q in queries if q["scope"] == sc)
            for sc in ["single_paper", "cross_paper"]
        },
        "grading_rubric": {
            "2": "Direct core answer chunk required to answer the question accurately.",
            "1": "Supporting context chunk adding helpful detail or secondary hop context.",
            "0": "Not designated relevant in independent source verification.",
        },
        "queries": queries,
    }
    OUT_PATH.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    print(f"Wrote {len(queries)} verified queries to {OUT_PATH}")
    print("Categories:", payload["category_counts"])
    print("Scopes:", payload["scope_counts"])
    print("All chunk IDs verified present in bench_corpus.db!")


if __name__ == "__main__":
    main()
