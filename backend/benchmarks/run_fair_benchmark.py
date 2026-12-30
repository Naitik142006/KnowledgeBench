"""Rigorous, reproducible fair benchmark comparing Baseline Hybrid RAG vs
OKF-Enriched Hybrid RAG on KnowledgeBench's isolated 6-paper corpus.

Features:
- Strict fixed K=5 comparison through identical rerank_and_deduplicate rules
- Separate cold-start (Trial 0) and warm-cache (Trials 1..3) measurements
- Chunk-level AND document-level P@5, R@5, Hit Rate@5, MRR, nDCG@5
- Overall + per-category + single-paper vs cross-paper breakdowns
- Mean / Median / P95 latency + OKF overhead latency
- OKF activation, helpful (added relevant), and harmful (added irrelevant) counts
- Paired bootstrap 95% confidence intervals (10,000 resamples, seed=42)
- Two-sided paired permutation test p-values (10,000 permutations, seed=42)
- 8-variant ablation study under the exact same K=5 rules
"""
from __future__ import annotations

import asyncio
import json
import os
import random
import statistics
import sys
import time
import uuid
from pathlib import Path
from typing import Any, Dict, List, Set

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

BASE = Path(__file__).resolve().parent
DB_PATH = BASE / "bench_corpus.db"
MANIFEST_PATH = BASE / "corpus_manifest.json"
QUERIES_PATH = BASE / "eval_queries_v1.json"
RESULTS_PATH = BASE / "results_v1.json"

# Point SQLAlchemy strictly to the isolated benchmark DB before importing app DB modules
os.environ["DATABASE_URL"] = f"sqlite+aiosqlite:///{DB_PATH.as_posix()}"

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.db.models.library import Document, DocumentChunk
from app.db.models.okf import OKFConcept, OKFRelation
from app.services.evaluation.benchmark import (
    BenchmarkCase,
    _merge_and_rerank_fixed_k,
    _score_ranking,
    compare_rag_vs_okf,
    percentage_improvement,
    percentile,
)
from app.services.okf.enrichment import OKFEnrichmentResult, _lexical_concept_match, enrich_with_okf
from app.services.rag.embedder import embed_query
from app.services.rag.search import (
    RankedChunk,
    _keyword_score,
    _parse_embedding,
    _tokenize,
    cosine_similarity,
    hybrid_retrieve_chunks,
    rerank_and_deduplicate,
)

K = 5
WARM_TRIALS = 3
N_BOOTSTRAP = 10_000
N_PERMUTATIONS = 10_000
SEED = 42


def paired_bootstrap_ci(deltas: List[float], n_boot: int = N_BOOTSTRAP, seed: int = SEED) -> Dict[str, float]:
    if not deltas:
        return {"mean": 0.0, "ci_low": 0.0, "ci_high": 0.0}
    rng = random.Random(seed)
    n = len(deltas)
    obs_mean = sum(deltas) / n
    boot_means = []
    for _ in range(n_boot):
        s = sum(deltas[rng.randrange(n)] for _ in range(n)) / n
        boot_means.append(s)
    boot_means.sort()
    lo = boot_means[int(0.025 * n_boot)]
    hi = boot_means[min(n_boot - 1, int(0.975 * n_boot))]
    return {"mean": round(obs_mean, 4), "ci_low": round(lo, 4), "ci_high": round(hi, 4)}


def paired_permutation_pvalue(deltas: List[float], n_perm: int = N_PERMUTATIONS, seed: int = SEED) -> float:
    """Two-sided paired sign-flip permutation test p-value."""
    if not deltas:
        return 1.0
    n = len(deltas)
    obs = abs(sum(deltas) / n)
    if obs == 0.0:
        return 1.0
    rng = random.Random(seed)
    extreme = 0
    for _ in range(n_perm):
        s = 0.0
        for d in deltas:
            s += d if rng.random() < 0.5 else -d
        if abs(s / n) >= obs - 1e-12:
            extreme += 1
    return round((extreme + 1) / (n_perm + 1), 4)


def significance_block(base_vals: List[float], cand_vals: List[float]) -> Dict[str, Any]:
    deltas = [c - b for b, c in zip(base_vals, cand_vals)]
    base_mean = sum(base_vals) / len(base_vals) if base_vals else 0.0
    cand_mean = sum(cand_vals) / len(cand_vals) if cand_vals else 0.0
    ci = paired_bootstrap_ci(deltas)
    p_val = paired_permutation_pvalue(deltas)
    nonzero = sum(1 for d in deltas if abs(d) > 1e-9)
    wins = sum(1 for d in deltas if d > 1e-9)
    losses = sum(1 for d in deltas if d < -1e-9)
    ties = len(deltas) - wins - losses
    sig = bool(p_val < 0.05 and (ci["ci_low"] > 0 or ci["ci_high"] < 0))
    return {
        "baseline_mean": round(base_mean, 4),
        "okf_mean": round(cand_mean, 4),
        "abs_diff": round(cand_mean - base_mean, 4),
        "pct_improvement": percentage_improvement(base_mean, cand_mean),
        "ci_95_low": ci["ci_low"],
        "ci_95_high": ci["ci_high"],
        "permutation_p": p_val,
        "statistically_significant_p05": sig,
        "wins": wins,
        "losses": losses,
        "ties": ties,
        "nonzero_pairs": nonzero,
    }


async def custom_okf_enrich(
    question: str,
    query_vector: List[float],
    allowed_doc_ids: List[uuid.UUID],
    existing_chunk_ids: Set[uuid.UUID],
    concepts: List[OKFConcept],
    all_rels: List[OKFRelation],
    chunks_by_doc: Dict[uuid.UUID, List[DocumentChunk]],
    mode: str,
) -> OKFEnrichmentResult:
    """Variant OKF enrichment for ablation study (in-memory over identical DB rows)."""
    q_tokens = set(_tokenize(question))
    concept_by_id = {c.id: c for c in concepts}
    scored = []
    for c in concepts:
        emb = _parse_embedding(c.embedding)
        lex = _lexical_concept_match(q_tokens, c)
        sim = cosine_similarity(query_vector, emb) if (emb and query_vector) else 0.0
        if mode == "lexical_only":
            if lex >= 0.45:
                scored.append((lex, c))
        elif mode == "sem_052":
            if sim >= 0.52:
                scored.append((sim, c))
        elif mode == "sem_072":
            if sim >= 0.72:
                scored.append((sim, c))
        elif mode in ("prod_gated", "prod_validated_only"):
            if sim >= 0.80 or (sim >= 0.72 and lex >= 0.30):
                scored.append((sim, c))
        else:
            raise ValueError(f"Unknown ablation mode: {mode}")

    if not scored:
        return OKFEnrichmentResult()
    scored.sort(key=lambda x: x[0], reverse=True)
    matched = scored[:5]
    matched_ids = {c.id for _, c in matched}
    allowed_cids = set(concept_by_id.keys())

    scoped = [
        r for r in all_rels
        if (r.source_concept_id in matched_ids or r.target_concept_id in matched_ids)
        and r.source_concept_id in allowed_cids
        and r.target_concept_id in allowed_cids
        and (r.validation_status == "validated" if mode == "prod_validated_only" else r.validation_status != "rejected")
    ]
    if not scoped:
        return OKFEnrichmentResult(is_enriched=False)

    neighbor_docs: Set[uuid.UUID] = set()
    for r in scoped[:8]:
        for cid in (r.source_concept_id, r.target_concept_id):
            c_obj = concept_by_id.get(cid)
            if c_obj and c_obj.document_id in allowed_doc_ids:
                neighbor_docs.add(c_obj.document_id)

    floor = 0.0 if mode == "sem_052" else (0.50 if mode == "lexical_only" else 0.65)
    cands = []
    for did in neighbor_docs:
        for ch in chunks_by_doc.get(did, []):
            if ch.id in existing_chunk_ids:
                continue
            emb = _parse_embedding(ch.embedding)
            sim = cosine_similarity(query_vector, emb) if (emb and query_vector) else 0.0
            if sim >= floor:
                cands.append(RankedChunk(chunk=ch, vector_score=sim, final_score=sim, via_okf=True))
    cands.sort(key=lambda x: x.final_score, reverse=True)
    return OKFEnrichmentResult(is_enriched=True, expanded_chunks=cands[:3])


def _aggregate_chunk_rows(rows: List[Dict[str, float]]) -> Dict[str, float]:
    return {
        m: round(sum(r[m] for r in rows) / len(rows), 4) if rows else 0.0
        for m in ["precision_at_k", "recall_at_k", "hit_rate_at_k", "mrr", "ndcg_at_k"]
    }


def _dedup_doc_ids(chunks: List[RankedChunk]) -> List[str]:
    seen: Set[str] = set()
    out: List[str] = []
    for rc in chunks:
        did = str(rc.chunk.document_id)
        if did not in seen:
            seen.add(did)
            out.append(did)
    return out


async def run() -> None:
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    eval_data = json.loads(QUERIES_PATH.read_text(encoding="utf-8"))
    user_id = uuid.UUID(manifest["user_id"])

    cases = [
        BenchmarkCase(
            question=q["question"],
            relevant_document_ids=q["relevant_document_ids"],
            relevant_chunk_ids=q["relevant_chunk_ids"],
            relevance_grades=q["relevance_grades"],
            category=q["category"],
            extra={"id": q["id"], "scope": q["scope"]},
        )
        for q in eval_data["queries"]
    ]

    engine = create_async_engine(f"sqlite+aiosqlite:///{DB_PATH.as_posix()}", future=True)
    SessionLocal = async_sessionmaker(engine, expire_on_commit=False, class_=AsyncSession)

    async with SessionLocal() as db:
        # Verify exact corpus contents
        doc_ids = list((await db.execute(select(Document.id).where(Document.owner_id == user_id))).scalars().all())
        all_chunks = list((await db.execute(select(DocumentChunk).where(DocumentChunk.document_id.in_(doc_ids)))).scalars().all())
        concepts = list((await db.execute(select(OKFConcept).where(OKFConcept.document_id.in_(doc_ids)))).scalars().all())
        rels = list((await db.execute(select(OKFRelation))).scalars().all())

        chunks_by_doc: Dict[uuid.UUID, List[DocumentChunk]] = {}
        for ch in all_chunks:
            chunks_by_doc.setdefault(ch.document_id, []).append(ch)

        # Check intra-doc vs cross-doc relations directly from DB
        cid_to_doc = {c.id: c.document_id for c in concepts}
        intra_rels = sum(
            1 for r in rels
            if cid_to_doc.get(r.source_concept_id) == cid_to_doc.get(r.target_concept_id)
            and cid_to_doc.get(r.source_concept_id) is not None
        )
        cross_rels = sum(
            1 for r in rels
            if cid_to_doc.get(r.source_concept_id) != cid_to_doc.get(r.target_concept_id)
            and cid_to_doc.get(r.source_concept_id) is not None
            and cid_to_doc.get(r.target_concept_id) is not None
        )
        rel_status_counts: Dict[str, int] = {}
        for r in rels:
            rel_status_counts[r.validation_status] = rel_status_counts.get(r.validation_status, 0) + 1

        # --- COLD-START MEASUREMENT (fresh FastEmbed init + first query) ---
        t_cold0 = time.perf_counter()
        q0_vec = await embed_query(cases[0].question)
        t_embed_cold_ms = round((time.perf_counter() - t_cold0) * 1000, 3)

        t_rag_c0 = time.perf_counter()
        c_rag, _ = await hybrid_retrieve_chunks(cases[0].question, q0_vec, doc_ids, db, top_k=K)
        t_rag_cold_ms = round((time.perf_counter() - t_rag_c0) * 1000, 3)

        t_okf_c0 = time.perf_counter()
        c_enr = await enrich_with_okf(cases[0].question, q0_vec, doc_ids, {r.chunk.id for r in c_rag}, db)
        _ = _merge_and_rerank_fixed_k(cases[0].question, c_rag, c_enr.expanded_chunks, k=K)
        t_okf_cold_overhead_ms = round((time.perf_counter() - t_okf_c0) * 1000, 3)

        cold_start = {
            "first_query_id": cases[0].extra["id"],
            "embed_cold_ms": t_embed_cold_ms,
            "baseline_rag_cold_ms": t_rag_cold_ms,
            "okf_overhead_cold_ms": t_okf_cold_overhead_ms,
            "okf_total_cold_ms": round(t_rag_cold_ms + t_okf_cold_overhead_ms, 3),
        }

        # --- WARM TRIALS (3 full passes through fixed compare_rag_vs_okf) ---
        warm_runs = []
        all_rag_lats: List[float] = []
        all_okf_lats: List[float] = []
        all_overhead_lats: List[float] = []

        for trial in range(1, WARM_TRIALS + 1):
            res = await compare_rag_vs_okf(cases=cases, user_id=user_id, db=db, k=K)
            warm_runs.append(res)
            for row in res["results"]:
                all_rag_lats.append(row["standard_rag"]["latency_ms"])
                all_okf_lats.append(row["rag_plus_okf"]["latency_ms"])
                all_overhead_lats.append(row["rag_plus_okf"]["okf_overhead_ms"])

        # Deterministic retrieval rankings verified across trials
        primary = warm_runs[-1]
        for idx, r in enumerate(primary["results"]):
            r["id"] = cases[idx].extra["id"]
            r["scope"] = cases[idx].extra["scope"]

        # Verify ranking determinism across warm trials
        deterministic = all(
            [row["standard_rag_chunk_ids"] for row in run["results"]]
            == [row["standard_rag_chunk_ids"] for row in primary["results"]]
            and [row["rag_plus_okf_chunk_ids"] for row in run["results"]]
            == [row["rag_plus_okf_chunk_ids"] for row in primary["results"]]
            for run in warm_runs
        )

        # --- PAIRED STATISTICAL SIGNIFICANCE (chunk & doc level) ---
        metrics = ["precision_at_k", "recall_at_k", "hit_rate_at_k", "mrr", "ndcg_at_k"]
        sig_chunk = {
            m: significance_block(
                [r["standard_rag_chunk"][m] for r in primary["results"]],
                [r["rag_plus_okf_chunk"][m] for r in primary["results"]],
            )
            for m in metrics
        }
        sig_doc = {
            m: significance_block(
                [r["standard_rag"][m] for r in primary["results"]],
                [r["rag_plus_okf"][m] for r in primary["results"]],
            )
            for m in metrics
        }

        # --- PER-CATEGORY & PER-SCOPE BREAKDOWN (chunk-level + doc-level) ---
        by_category: Dict[str, Any] = {}
        for cat in ["direct_factual", "semantic", "relationship", "multi_hop"]:
            sub = [r for r in primary["results"] if r["category"] == cat]
            by_category[cat] = {
                "count": len(sub),
                "okf_enriched": sum(1 for r in sub if r["okf_enriched"]),
                "okf_retained_in_top_k_cases": sum(1 for r in sub if r["okf_retained_in_top_k"] > 0),
                "okf_added_relevant_cases": sum(1 for r in sub if r["okf_added_relevant"] > 0),
                "okf_added_irrelevant_cases": sum(1 for r in sub if r["okf_added_irrelevant"] > 0),
                "chunk_baseline": _aggregate_chunk_rows([r["standard_rag_chunk"] for r in sub]),
                "chunk_okf": _aggregate_chunk_rows([r["rag_plus_okf_chunk"] for r in sub]),
                "doc_baseline": _aggregate_chunk_rows([r["standard_rag"] for r in sub]),
                "doc_okf": _aggregate_chunk_rows([r["rag_plus_okf"] for r in sub]),
            }

        by_scope: Dict[str, Any] = {}
        for sc in ["single_paper", "cross_paper"]:
            sub = [r for r in primary["results"] if r["scope"] == sc]
            by_scope[sc] = {
                "count": len(sub),
                "okf_enriched": sum(1 for r in sub if r["okf_enriched"]),
                "okf_added_relevant_cases": sum(1 for r in sub if r["okf_added_relevant"] > 0),
                "okf_added_irrelevant_cases": sum(1 for r in sub if r["okf_added_irrelevant"] > 0),
                "chunk_baseline": _aggregate_chunk_rows([r["standard_rag_chunk"] for r in sub]),
                "chunk_okf": _aggregate_chunk_rows([r["rag_plus_okf_chunk"] for r in sub]),
                "doc_baseline": _aggregate_chunk_rows([r["standard_rag"] for r in sub]),
                "doc_okf": _aggregate_chunk_rows([r["rag_plus_okf"] for r in sub]),
            }

        # --- LATENCY SUMMARY (pooled across 3 warm trials = 84 observations) ---
        avg_rag_ms = statistics.mean(all_rag_lats)
        avg_okf_ms = statistics.mean(all_okf_lats)
        avg_ov_ms = statistics.mean(all_overhead_lats)
        latency_summary = {
            "warm_observations": len(all_rag_lats),
            "baseline_rag": {
                "mean_ms": round(avg_rag_ms, 3),
                "median_ms": round(statistics.median(all_rag_lats), 3),
                "p95_ms": percentile(all_rag_lats, 95.0),
            },
            "okf_enriched_rag": {
                "mean_ms": round(avg_okf_ms, 3),
                "median_ms": round(statistics.median(all_okf_lats), 3),
                "p95_ms": percentile(all_okf_lats, 95.0),
            },
            "okf_overhead": {
                "mean_ms": round(avg_ov_ms, 3),
                "median_ms": round(statistics.median(all_overhead_lats), 3),
                "p95_ms": percentile(all_overhead_lats, 95.0),
            },
            "latency_increase_pct": percentage_improvement(avg_rag_ms, avg_okf_ms),
        }

        # --- ABLATION STUDY (8 variants, identical queries, strict fixed K=5) ---
        qvecs = [await embed_query(c.question) for c in cases]
        ablation_variants = [
            "vector_only",
            "keyword_only",
            "hybrid_rrf_baseline",
            "okf_lexical_only",
            "okf_sem_052",
            "okf_sem_072",
            "okf_prod_gated",
            "okf_prod_validated_only",
        ]
        ablation_results: Dict[str, Any] = {}

        for var in ablation_variants:
            chunk_rows = []
            doc_rows = []
            enriched_n = 0
            retained_n = 0
            add_rel_n = 0
            add_irrel_n = 0
            lats = []

            for case, qvec in zip(cases, qvecs):
                t0 = time.perf_counter()
                q_tokens = _tokenize(case.question)

                if var == "vector_only":
                    scored = [
                        RankedChunk(chunk=ch, vector_score=cosine_similarity(qvec, _parse_embedding(ch.embedding)))
                        for ch in all_chunks
                    ]
                    scored.sort(key=lambda x: x.vector_score, reverse=True)
                    final_chunks = scored[:K]
                    enr = OKFEnrichmentResult()
                    base_ids = {r.chunk.id for r in final_chunks}
                elif var == "keyword_only":
                    scored = [
                        RankedChunk(chunk=ch, keyword_score=_keyword_score(q_tokens, (ch.content or "").lower()))
                        for ch in all_chunks
                    ]
                    scored = [s for s in scored if s.keyword_score > 0]
                    scored.sort(key=lambda x: x.keyword_score, reverse=True)
                    final_chunks = scored[:K]
                    enr = OKFEnrichmentResult()
                    base_ids = {r.chunk.id for r in final_chunks}
                else:
                    base_chunks, _ = await hybrid_retrieve_chunks(case.question, qvec, doc_ids, db, top_k=K)
                    base_ids = {r.chunk.id for r in base_chunks}
                    if var == "hybrid_rrf_baseline":
                        enr = OKFEnrichmentResult()
                        final_chunks = base_chunks
                    else:
                        mode_map = {
                            "okf_lexical_only": "lexical_only",
                            "okf_sem_052": "sem_052",
                            "okf_sem_072": "sem_072",
                            "okf_prod_gated": "prod_gated",
                            "okf_prod_validated_only": "prod_validated_only",
                        }
                        enr = await custom_okf_enrich(
                            case.question, qvec, doc_ids, base_ids, concepts, rels, chunks_by_doc, mode_map[var]
                        )
                        final_chunks = _merge_and_rerank_fixed_k(case.question, base_chunks, enr.expanded_chunks, k=K)

                lats.append((time.perf_counter() - t0) * 1000)

                if enr.is_enriched:
                    enriched_n += 1
                rel_chunks = set(case.relevant_chunk_ids or [])
                rel_docs = set(case.relevant_document_ids)
                got_chunks = [str(rc.chunk.id) for rc in final_chunks[:K]]
                got_docs = _dedup_doc_ids(final_chunks)[:K]

                if var not in ("vector_only", "keyword_only", "hybrid_rrf_baseline"):
                    new_ids = [str(rc.chunk.id) for rc in final_chunks[:K] if rc.chunk.id not in base_ids]
                    if new_ids:
                        retained_n += 1
                    if any(cid in rel_chunks for cid in new_ids):
                        add_rel_n += 1
                    if any(cid not in rel_chunks for cid in new_ids):
                        add_irrel_n += 1

                c_grades = {cid: float(case.relevance_grades[cid]) for cid in rel_chunks}
                d_grades = {did: float(case.relevance_grades[did]) for did in rel_docs}
                chunk_rows.append(_score_ranking(got_chunks, rel_chunks, c_grades, K))
                doc_rows.append(_score_ranking(got_docs, rel_docs, d_grades, K))

            ablation_results[var] = {
                "chunk": _aggregate_chunk_rows(chunk_rows),
                "doc": _aggregate_chunk_rows(doc_rows),
                "okf_enriched_queries": enriched_n,
                "queries_with_okf_retained_in_top_k": retained_n,
                "queries_added_relevant": add_rel_n,
                "queries_added_irrelevant": add_irrel_n,
                "mean_latency_ms": round(statistics.mean(lats), 3),
                "median_latency_ms": round(statistics.median(lats), 3),
            }

        # --- OKF DIAGNOSTICS ---
        okf_diagnostics = {
            "total_documents": len(doc_ids),
            "total_chunks": len(all_chunks),
            "concepts_extracted": manifest["okf_stats"]["total_concepts_extracted"],
            "concepts_kept": manifest["okf_stats"]["total_concepts_kept"],
            "relations_raw": manifest["okf_stats"]["total_relations_raw"],
            "relations_validated": rel_status_counts.get("validated", 0),
            "relations_weak_evidence": rel_status_counts.get("weak_evidence", 0),
            "relations_unvalidated": rel_status_counts.get("unvalidated", 0),
            "relations_dropped": manifest["okf_stats"]["total_relations_dropped"],
            "intra_document_relations": intra_rels,
            "cross_document_relations": cross_rels,
            "manifest_extraction_errors": manifest["okf_stats"]["extraction_errors"],
            "validation_warnings_count": manifest["okf_stats"]["validation_warnings_count"],
            "queries_enriched": primary["enriched_cases"],
            "queries_okf_expanded_candidates_gt0": sum(
                1 for r in primary["results"] if r["okf_expanded_candidates"] > 0
            ),
            "queries_okf_retained_in_top_k": sum(
                1 for r in primary["results"] if r["okf_retained_in_top_k"] > 0
            ),
            "queries_okf_added_relevant": primary["cases_added_relevant"],
            "queries_okf_added_irrelevant": primary["cases_added_irrelevant"],
        }

        report = {
            "benchmark_version": "v1.0",
            "timestamp_utc": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "settings": {
                "k": K,
                "fair_fixed_k": True,
                "warm_trials": WARM_TRIALS,
                "bootstrap_resamples": N_BOOTSTRAP,
                "permutation_trials": N_PERMUTATIONS,
                "random_seed": SEED,
                "embedding_model": os.getenv("EMBEDDING_MODEL", "BAAI/bge-small-en-v1.5"),
                "db_dialect": "sqlite",
                "retrieval_mode": "sqlite_hybrid_rrf",
                "prod_okf_gate": "sim >= 0.80 OR (sim >= 0.72 AND lex >= 0.30)",
                "prod_expanded_chunk_floor": 0.65,
                "deterministic_across_warm_trials": deterministic,
            },
            "cold_start": cold_start,
            "latency_summary": latency_summary,
            "okf_diagnostics": okf_diagnostics,
            "overall_chunk_summary": {
                "baseline_rag": primary["standard_rag_chunk_summary"],
                "okf_enriched_rag": primary["rag_plus_okf_chunk_summary"],
                "paired_comparison": sig_chunk,
            },
            "overall_doc_summary": {
                "baseline_rag": primary["standard_rag_summary"],
                "okf_enriched_rag": primary["rag_plus_okf_summary"],
                "paired_comparison": sig_doc,
            },
            "by_category": by_category,
            "by_scope": by_scope,
            "ablation_study": ablation_results,
            "per_query_results": primary["results"],
        }

        RESULTS_PATH.write_text(json.dumps(report, indent=2), encoding="utf-8")
        print(f"Saved full benchmark report JSON to {RESULTS_PATH}")
        print("Deterministic across warm trials:", deterministic)
        print("Chunk-level baseline vs OKF:", json.dumps(sig_chunk, indent=2))
        print("Doc-level baseline vs OKF:", json.dumps(sig_doc, indent=2))
        print("OKF diagnostics:", json.dumps(okf_diagnostics, indent=2))
        print("Cold start:", json.dumps(cold_start, indent=2))
        print("Latency summary:", json.dumps(latency_summary, indent=2))
        print("Ablation summary:")
        for v, data in ablation_results.items():
            print(
                f"  {v:24s} | C-P@5={data['chunk']['precision_at_k']:.4f} "
                f"C-R@5={data['chunk']['recall_at_k']:.4f} C-HR@5={data['chunk']['hit_rate_at_k']:.4f} "
                f"C-MRR={data['chunk']['mrr']:.4f} C-nDCG@5={data['chunk']['ndcg_at_k']:.4f} | "
                f"D-nDCG@5={data['doc']['ndcg_at_k']:.4f} | enr={data['okf_enriched_queries']} "
                f"ret={data['queries_with_okf_retained_in_top_k']} +rel={data['queries_added_relevant']} "
                f"+irr={data['queries_added_irrelevant']} | {data['mean_latency_ms']:.2f}ms"
            )

    await engine.dispose()


if __name__ == "__main__":
    asyncio.run(run())
