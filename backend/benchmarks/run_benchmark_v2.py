"""Fair, reproducible v2 benchmark comparing:
1. orig_baseline_rag          - Exact v1 Standard Hybrid RAG (no diversity, no OKF)
2. orig_okf_rag               - Exact v1 OKF-Enriched RAG (intra-doc only, blind doc scan, no diversity)
3. baseline_rag_diversity     - Fix 3 ONLY: Standard Hybrid RAG + per-doc diversity (no OKF)
4. improved_okf_prov_only     - Fix 1 + Fix 2 ONLY: cross-doc links + chunk provenance (no diversity)
5. improved_okf_full          - Fix 1 + Fix 2 + Fix 3: Full Improved OKF-Enriched Hybrid RAG

Plus a diversity sensitivity grid so the single-paper vs. cross-paper trade-off is completely transparent.
Uses the EXACT SAME eval_queries_v1.json, bench_corpus.db chunks, FastEmbed embeddings, and strict K=5.

Produces:
- benchmarks/results_v2.json
- benchmarks/metrics_comparison_v2.csv
- benchmarks/per_query_results_v2.csv
- benchmarks/benchmark_comparison_v2.png
"""
from __future__ import annotations

import asyncio
import csv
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
RESULTS_V1_PATH = BASE / "results_v1.json"
RESULTS_V2_PATH = BASE / "results_v2.json"
METRICS_CSV_PATH = BASE / "metrics_comparison_v2.csv"
PER_QUERY_CSV_PATH = BASE / "per_query_results_v2.csv"
CHART_PATH = BASE / "benchmark_comparison_v2.png"

os.environ["DATABASE_URL"] = f"sqlite+aiosqlite:///{DB_PATH.as_posix()}"

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import settings
from app.db.models.library import Document, DocumentChunk
from app.db.models.okf import OKFConcept, OKFRelation
from app.services.evaluation.benchmark import (
    _dedup_doc_ids,
    _merge_and_rerank_fixed_k,
    _score_ranking,
    percentage_improvement,
    percentile,
)
from app.services.okf.enrichment import OKFEnrichmentResult, enrich_with_okf
from app.services.okf.linker import CROSS_DOC_LINK_PREFIX
from app.services.rag.embedder import embed_query
from app.services.rag.search import RankedChunk, _parse_embedding, cosine_similarity, hybrid_retrieve_chunks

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
    obs = sum(deltas) / n
    boots = sorted(sum(deltas[rng.randrange(n)] for _ in range(n)) / n for _ in range(n_boot))
    return {
        "mean": round(obs, 4),
        "ci_low": round(boots[int(0.025 * n_boot)], 4),
        "ci_high": round(boots[min(n_boot - 1, int(0.975 * n_boot))], 4),
    }


def paired_permutation_pvalue(deltas: List[float], n_perm: int = N_PERMUTATIONS, seed: int = SEED) -> float:
    if not deltas:
        return 1.0
    n = len(deltas)
    obs = abs(sum(deltas) / n)
    if obs == 0.0:
        return 1.0
    rng = random.Random(seed)
    extreme = 0
    for _ in range(n_perm):
        s = sum(d if rng.random() < 0.5 else -d for d in deltas)
        if abs(s / n) >= obs - 1e-12:
            extreme += 1
    return round((extreme + 1) / (n_perm + 1), 4)


def sig_stats(base_vals: List[float], cand_vals: List[float]) -> Dict[str, Any]:
    deltas = [c - b for b, c in zip(base_vals, cand_vals)]
    b_mean = sum(base_vals) / len(base_vals) if base_vals else 0.0
    c_mean = sum(cand_vals) / len(cand_vals) if cand_vals else 0.0
    ci = paired_bootstrap_ci(deltas)
    pval = paired_permutation_pvalue(deltas)
    wins = sum(1 for d in deltas if d > 1e-9)
    losses = sum(1 for d in deltas if d < -1e-9)
    ties = len(deltas) - wins - losses
    return {
        "baseline_mean": round(b_mean, 4),
        "candidate_mean": round(c_mean, 4),
        "abs_diff": round(c_mean - b_mean, 4),
        "pct_improvement": percentage_improvement(b_mean, c_mean),
        "ci_95_low": ci["ci_low"],
        "ci_95_high": ci["ci_high"],
        "permutation_p": pval,
        "statistically_significant_p05": bool(pval < 0.05 and (ci["ci_low"] > 0 or ci["ci_high"] < 0)),
        "wins": wins,
        "losses": losses,
        "ties": ties,
    }


def _agg(rows: List[Dict[str, float]]) -> Dict[str, float]:
    keys = ["precision_at_k", "recall_at_k", "hit_rate_at_k", "mrr", "ndcg_at_k"]
    return {k: round(sum(r[k] for r in rows) / len(rows), 4) if rows else 0.0 for k in keys}


async def run_legacy_v1_okf(
    question: str,
    qvec: List[float],
    doc_ids: List[uuid.UUID],
    existing_ids: Set[uuid.UUID],
    concepts: List[OKFConcept],
    intra_rels: List[OKFRelation],
    chunks_by_doc: Dict[uuid.UUID, List[DocumentChunk]],
) -> OKFEnrichmentResult:
    """Faithfully replays v1 OKF (intra-doc edges only, blind whole-doc cosine scan)."""
    from app.services.okf.enrichment import _lexical_concept_match
    from app.services.rag.search import _tokenize

    qt = set(_tokenize(question))
    concept_by_id = {c.id: c for c in concepts}
    scored = []
    for c in concepts:
        emb = _parse_embedding(c.embedding)
        lex = _lexical_concept_match(qt, c)
        if emb and qvec:
            sc = cosine_similarity(qvec, emb)
            if sc >= 0.80 or (sc >= 0.72 and lex >= 0.30):
                scored.append((sc, c))
        elif lex >= 0.45:
            scored.append((lex, c))
    if not scored:
        return OKFEnrichmentResult()
    scored.sort(key=lambda x: x[0], reverse=True)
    matched_ids = {c.id for _, c in scored[:5]}
    scoped = [
        r for r in intra_rels
        if (r.source_concept_id in matched_ids or r.target_concept_id in matched_ids)
        and r.validation_status != "rejected"
    ][:8]
    if not scoped:
        return OKFEnrichmentResult(is_enriched=False)

    neighbor_docs = set()
    for r in scoped:
        for cid in (r.source_concept_id, r.target_concept_id):
            co = concept_by_id.get(cid)
            if co and co.document_id in doc_ids:
                neighbor_docs.add(co.document_id)

    cands = []
    for did in neighbor_docs:
        for ch in chunks_by_doc.get(did, []):
            if ch.id in existing_ids:
                continue
            emb = _parse_embedding(ch.embedding)
            sim = cosine_similarity(qvec, emb) if (emb and qvec) else 0.0
            if sim >= 0.65:
                cands.append(RankedChunk(chunk=ch, vector_score=sim, final_score=sim, via_okf=True))
    cands.sort(key=lambda x: x.final_score, reverse=True)
    return OKFEnrichmentResult(is_enriched=True, expanded_chunks=cands[:3])


def render_comparison_chart(summary_configs: Dict[str, Any], out_path: Path) -> None:
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    import numpy as np

    labels = [
        ("orig_baseline_rag", "Original\nHybrid RAG"),
        ("orig_okf_rag", "Original\nOKF (v1)"),
        ("baseline_rag_diversity", "Hybrid RAG\n+ Diversity"),
        ("improved_okf_prov_only", "OKF v2\n(Cross-Doc+Prov)"),
        ("improved_okf_full", "Improved OKF\n(All 3 Fixes)"),
    ]
    colors = ["#64748b", "#f59e0b", "#3b82f6", "#8b5cf6", "#10b981"]

    fig, axes = plt.subplots(1, 3, figsize=(16, 5.4), dpi=160)
    fig.patch.set_facecolor("#0b1120")
    for ax in axes:
        ax.set_facecolor("#111827")
        ax.tick_params(colors="#cbd5e1", labelsize=8.5)
        for sp in ("top", "right"):
            ax.spines[sp].set_visible(False)
        for sp in ("bottom", "left"):
            ax.spines[sp].set_color("#334155")
        ax.grid(axis="y", color="#1f2937", linestyle="--", linewidth=0.6, alpha=0.8)
        ax.set_axisbelow(True)

    # Panel 1: Overall Chunk-Level Retrieval Metrics (K=5)
    metric_keys = ["precision_at_k", "recall_at_k", "hit_rate_at_k", "mrr", "ndcg_at_k"]
    metric_names = ["P@5", "R@5", "HR@5", "MRR", "nDCG@5"]
    x = np.arange(len(metric_names))
    w = 0.16
    for idx, (cfg_key, disp) in enumerate(labels):
        vals = [summary_configs[cfg_key]["chunk"][mk] for mk in metric_keys]
        axes[0].bar(x + (idx - 2) * w, vals, width=w, color=colors[idx], label=disp.replace("\n", " "))
    axes[0].set_title("Overall Chunk Metrics (n=28, K=5)", color="#f8fafc", fontsize=11, fontweight="bold", pad=10)
    axes[0].set_xticks(x)
    axes[0].set_xticklabels(metric_names, color="#e2e8f0")
    axes[0].set_ylim(0, 1.08)
    axes[0].set_ylabel("Score", color="#cbd5e1")

    # Panel 2: Cross-Paper Multi-Hop (n=4, K=5)
    cp_keys = ["precision_at_k", "recall_at_k", "hit_rate_at_k", "ndcg_at_k"]
    cp_names = ["Chunk\nP@5", "Chunk\nR@5", "Doc\nR@5", "Doc\nnDCG@5"]
    x2 = np.arange(len(cp_names))
    for idx, (cfg_key, disp) in enumerate(labels):
        sc = summary_configs[cfg_key]["by_scope"]["cross_paper"]
        vals = [
            sc["chunk"]["precision_at_k"],
            sc["chunk"]["recall_at_k"],
            sc["doc"]["recall_at_k"],
            sc["doc"]["ndcg_at_k"],
        ]
        axes[1].bar(x2 + (idx - 2) * w, vals, width=w, color=colors[idx])
    axes[1].set_title("Cross-Paper Multi-Hop (n=4, K=5)", color="#f8fafc", fontsize=11, fontweight="bold", pad=10)
    axes[1].set_xticks(x2)
    axes[1].set_xticklabels(cp_names, color="#e2e8f0")
    axes[1].set_ylim(0, 1.12)

    # Panel 3: Latency (Mean & P95, ms)
    x3 = np.arange(len(labels))
    means = [summary_configs[k]["latency"]["mean_ms"] for k, _ in labels]
    p95s = [summary_configs[k]["latency"]["p95_ms"] for k, _ in labels]
    axes[2].bar(x3 - 0.18, means, width=0.35, color="#38bdf8", label="Mean ms")
    axes[2].bar(x3 + 0.18, p95s, width=0.35, color="#f472b6", label="P95 ms")
    for i, (mn, p9) in enumerate(zip(means, p95s)):
        axes[2].text(i - 0.18, mn + 2, f"{mn:.0f}", ha="center", va="bottom", color="#e2e8f0", fontsize=7.5)
        axes[2].text(i + 0.18, p9 + 2, f"{p9:.0f}", ha="center", va="bottom", color="#e2e8f0", fontsize=7.5)
    axes[2].set_title("Warm Retrieval Latency (ms)", color="#f8fafc", fontsize=11, fontweight="bold", pad=10)
    axes[2].set_xticks(x3)
    axes[2].set_xticklabels([d for _, d in labels], color="#e2e8f0", fontsize=7.8)
    axes[2].set_ylabel("Latency (ms)", color="#cbd5e1")
    axes[2].legend(frameon=False, labelcolor="#e2e8f0", fontsize=8.5, loc="upper left")

    handles, leg_labels = axes[0].get_legend_handles_labels()
    fig.legend(
        handles, leg_labels, loc="lower center", ncol=5, frameon=False,
        labelcolor="#e2e8f0", fontsize=8.5, bbox_to_anchor=(0.5, 0.01),
    )
    fig.suptitle(
        "KnowledgeBench v2 Fair Benchmark: Original RAG vs. Original OKF vs. Improved OKF",
        color="#f8fafc", fontsize=13.5, fontweight="bold", y=0.97,
    )
    plt.tight_layout(rect=[0, 0.08, 1, 0.92])
    plt.savefig(out_path, dpi=160, facecolor=fig.get_facecolor())
    plt.close(fig)


async def evaluate_config(
    name: str,
    queries: List[Dict[str, Any]],
    qvecs: List[List[float]],
    doc_ids: List[uuid.UUID],
    concepts: List[OKFConcept],
    intra_rels: List[OKFRelation],
    chunks_by_doc: Dict[uuid.UUID, List[DocumentChunk]],
    db: AsyncSession,
    use_okf: bool,
    okf_mode: str,  # 'none' | 'legacy_v1' | 'provenance_v2'
    max_per_doc: int,
    div_penalty: float,
    div_ratio: float,
    trials: int = WARM_TRIALS,
) -> Dict[str, Any]:
    all_lats: List[float] = []
    all_ov_lats: List[float] = []
    last_rows: List[Dict[str, Any]] = []

    for _ in range(trials):
        rows = []
        for q, qvec in zip(queries, qvecs):
            t0 = time.perf_counter()
            base_chunks, mode = await hybrid_retrieve_chunks(
                question=q["question"],
                query_vector=qvec,
                allowed_doc_ids=doc_ids,
                db=db,
                top_k=K,
                max_chunks_per_doc=max_per_doc,
                doc_diversity_penalty=div_penalty,
                diversity_min_score_ratio=div_ratio,
            )
            t_base = (time.perf_counter() - t0) * 1000
            t_ov = 0.0
            enr = OKFEnrichmentResult()
            final_chunks = base_chunks
            base_ids = {rc.chunk.id for rc in base_chunks}

            if use_okf:
                t1 = time.perf_counter()
                if okf_mode == "legacy_v1":
                    enr = await run_legacy_v1_okf(
                        q["question"], qvec, doc_ids, base_ids, concepts, intra_rels, chunks_by_doc
                    )
                else:
                    enr = await enrich_with_okf(
                        question=q["question"],
                        query_vector=qvec,
                        allowed_doc_ids=doc_ids,
                        existing_chunk_ids=base_ids,
                        db=db,
                        use_chunk_provenance=True,
                    )
                final_chunks = _merge_and_rerank_fixed_k(
                    q["question"],
                    base_chunks,
                    enr.expanded_chunks,
                    k=K,
                    max_chunks_per_doc=max_per_doc,
                    doc_diversity_penalty=div_penalty,
                    diversity_min_score_ratio=div_ratio,
                )
                t_ov = (time.perf_counter() - t1) * 1000

            t_tot = t_base + t_ov
            all_lats.append(t_tot)
            all_ov_lats.append(t_ov)

            rel_chunks = set(q["relevant_chunk_ids"])
            rel_docs = set(q["relevant_document_ids"])
            c_grades = {cid: float(q["relevance_grades"][cid]) for cid in rel_chunks}
            d_grades = {did: float(q["relevance_grades"][did]) for did in rel_docs}

            got_chunks = [str(rc.chunk.id) for rc in final_chunks[:K]]
            got_docs = _dedup_doc_ids(final_chunks)[:K]
            exp_ids = [str(rc.chunk.id) for rc in enr.expanded_chunks]
            retained_new = [cid for cid in got_chunks if cid not in {str(x) for x in base_ids}]

            rows.append({
                "id": q["id"],
                "category": q["category"],
                "scope": q["scope"],
                "question": q["question"],
                "okf_enriched": enr.is_enriched,
                "okf_cross_doc_rels": enr.cross_doc_relations_used,
                "okf_expanded_count": len(exp_ids),
                "okf_expanded_relevant": sum(1 for cid in exp_ids if cid in rel_chunks),
                "okf_expanded_irrelevant": sum(1 for cid in exp_ids if cid not in rel_chunks),
                "okf_retained_in_top_k": len(retained_new),
                "okf_added_relevant": sum(1 for cid in retained_new if cid in rel_chunks),
                "okf_added_irrelevant": sum(1 for cid in retained_new if cid not in rel_chunks),
                "okf_untraceable_skipped": enr.untraceable_skipped,
                "latency_ms": round(t_tot, 3),
                "okf_overhead_ms": round(t_ov, 3),
                "unique_docs_in_top_k": len(got_docs),
                "chunk_ids": got_chunks,
                "doc_ids": got_docs,
                "chunk": _score_ranking(got_chunks, rel_chunks, c_grades, K),
                "doc": _score_ranking(got_docs, rel_docs, d_grades, K),
            })
        last_rows = rows

    by_category = {}
    for cat in ["direct_factual", "semantic", "relationship", "multi_hop"]:
        sub = [r for r in last_rows if r["category"] == cat]
        by_category[cat] = {
            "count": len(sub),
            "chunk": _agg([r["chunk"] for r in sub]),
            "doc": _agg([r["doc"] for r in sub]),
        }

    by_scope = {}
    for sc in ["single_paper", "cross_paper"]:
        sub = [r for r in last_rows if r["scope"] == sc]
        by_scope[sc] = {
            "count": len(sub),
            "chunk": _agg([r["chunk"] for r in sub]),
            "doc": _agg([r["doc"] for r in sub]),
            "avg_unique_docs_in_top_k": round(statistics.mean(r["unique_docs_in_top_k"] for r in sub), 2) if sub else 0.0,
        }

    return {
        "name": name,
        "chunk": _agg([r["chunk"] for r in last_rows]),
        "doc": _agg([r["doc"] for r in last_rows]),
        "by_category": by_category,
        "by_scope": by_scope,
        "latency": {
            "mean_ms": round(statistics.mean(all_lats), 3),
            "median_ms": round(statistics.median(all_lats), 3),
            "p95_ms": percentile(all_lats, 95.0),
            "okf_overhead_mean_ms": round(statistics.mean(all_ov_lats), 3),
            "okf_overhead_p95_ms": percentile(all_ov_lats, 95.0),
        },
        "okf_stats": {
            "queries_enriched": sum(1 for r in last_rows if r["okf_enriched"]),
            "queries_with_cross_doc_rel": sum(1 for r in last_rows if r["okf_cross_doc_rels"] > 0),
            "total_expanded_candidates": sum(r["okf_expanded_count"] for r in last_rows),
            "expanded_relevant": sum(r["okf_expanded_relevant"] for r in last_rows),
            "expanded_irrelevant": sum(r["okf_expanded_irrelevant"] for r in last_rows),
            "queries_retained_in_top_k": sum(1 for r in last_rows if r["okf_retained_in_top_k"] > 0),
            "queries_added_relevant": sum(1 for r in last_rows if r["okf_added_relevant"] > 0),
            "queries_added_irrelevant": sum(1 for r in last_rows if r["okf_added_irrelevant"] > 0),
            "total_untraceable_skipped": sum(r["okf_untraceable_skipped"] for r in last_rows),
        },
        "rows": last_rows,
    }


async def main() -> None:
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    eval_data = json.loads(QUERIES_PATH.read_text(encoding="utf-8"))
    queries = eval_data["queries"]
    user_id = uuid.UUID(manifest["user_id"])

    engine = create_async_engine(os.environ["DATABASE_URL"], future=True)
    Session = async_sessionmaker(engine, expire_on_commit=False, class_=AsyncSession)

    async with Session() as db:
        doc_ids = list((await db.execute(select(Document.id).where(Document.owner_id == user_id))).scalars().all())
        all_chunks = list((await db.execute(select(DocumentChunk).where(DocumentChunk.document_id.in_(doc_ids)))).scalars().all())
        concepts = list((await db.execute(select(OKFConcept).where(OKFConcept.document_id.in_(doc_ids)))).scalars().all())
        all_rels = list((await db.execute(select(OKFRelation))).scalars().all())

        chunks_by_doc: Dict[uuid.UUID, List[DocumentChunk]] = {}
        for ch in all_chunks:
            chunks_by_doc.setdefault(ch.document_id, []).append(ch)

        intra_rels = [r for r in all_rels if not (r.evidence_reference or "").startswith(CROSS_DOC_LINK_PREFIX)]
        cross_rels = [r for r in all_rels if (r.evidence_reference or "").startswith(CROSS_DOC_LINK_PREFIX)]

        # Corpus OKF integrity summary
        concepts_with_prov = sum(1 for c in concepts if c.source_chunk_ids)
        rels_with_prov = sum(1 for r in all_rels if r.evidence_chunk_ids)
        status_counts: Dict[str, int] = {}
        for r in all_rels:
            status_counts[r.validation_status] = status_counts.get(r.validation_status, 0) + 1

        # Precompute query embeddings (same FastEmbed BAAI/bge-small-en-v1.5 across all configs)
        qvecs = [await embed_query(q["question"]) for q in queries]

        configs_spec = [
            ("orig_baseline_rag", False, "none", 0, 0.0, 1.0),
            ("orig_okf_rag", True, "legacy_v1", 0, 0.0, 1.0),
            (
                "baseline_rag_diversity",
                False,
                "none",
                settings.retrieval_max_chunks_per_doc,
                settings.retrieval_doc_diversity_penalty,
                settings.retrieval_diversity_min_score_ratio,
            ),
            ("improved_okf_prov_only", True, "provenance_v2", 0, 0.0, 1.0),
            (
                "improved_okf_full",
                True,
                "provenance_v2",
                settings.retrieval_max_chunks_per_doc,
                settings.retrieval_doc_diversity_penalty,
                settings.retrieval_diversity_min_score_ratio,
            ),
        ]

        results: Dict[str, Any] = {}
        for name, use_okf, okf_mode, mpd, pen, rat in configs_spec:
            res = await evaluate_config(
                name, queries, qvecs, doc_ids, concepts, intra_rels, chunks_by_doc, db,
                use_okf=use_okf, okf_mode=okf_mode, max_per_doc=mpd, div_penalty=pen, div_ratio=rat,
            )
            results[name] = res
            c = res["chunk"]
            d = res["doc"]
            cp = res["by_scope"]["cross_paper"]
            print(
                f"{name:24s} | C-P@5={c['precision_at_k']:.4f} C-R@5={c['recall_at_k']:.4f} "
                f"C-HR@5={c['hit_rate_at_k']:.4f} C-MRR={c['mrr']:.4f} C-nDCG@5={c['ndcg_at_k']:.4f} | "
                f"D-R@5={d['recall_at_k']:.4f} CP-D-R@5={cp['doc']['recall_at_k']:.4f} | "
                f"lat={res['latency']['mean_ms']:.1f}ms (p95={res['latency']['p95_ms']:.1f}ms) | "
                f"exp={res['okf_stats']['expanded_relevant']}/{res['okf_stats']['total_expanded_candidates']} rel"
            )

        # Diversity sensitivity grid (max_per_doc x penalty) on improved OKF
        diversity_grid = []
        for mpd in [2, 3, 4]:
            for pen in [0.04, 0.08, 0.12]:
                g = await evaluate_config(
                    f"mpd{mpd}_p{pen:.2f}", queries, qvecs, doc_ids, concepts, intra_rels, chunks_by_doc, db,
                    use_okf=True, okf_mode="provenance_v2", max_per_doc=mpd, div_penalty=pen, div_ratio=0.72, trials=1,
                )
                diversity_grid.append({
                    "max_chunks_per_doc": mpd,
                    "doc_diversity_penalty": pen,
                    "chunk": g["chunk"],
                    "doc": g["doc"],
                    "single_paper_chunk_ndcg5": g["by_scope"]["single_paper"]["chunk"]["ndcg_at_k"],
                    "cross_paper_chunk_ndcg5": g["by_scope"]["cross_paper"]["chunk"]["ndcg_at_k"],
                    "cross_paper_doc_recall5": g["by_scope"]["cross_paper"]["doc"]["recall_at_k"],
                    "cross_paper_avg_docs": g["by_scope"]["cross_paper"]["avg_unique_docs_in_top_k"],
                })

        # Statistical significance comparisons
        metric_keys = ["precision_at_k", "recall_at_k", "hit_rate_at_k", "mrr", "ndcg_at_k"]
        comparisons = {
            "improved_okf_full_vs_orig_baseline": {
                "chunk": {
                    mk: sig_stats(
                        [r["chunk"][mk] for r in results["orig_baseline_rag"]["rows"]],
                        [r["chunk"][mk] for r in results["improved_okf_full"]["rows"]],
                    )
                    for mk in metric_keys
                },
                "doc": {
                    mk: sig_stats(
                        [r["doc"][mk] for r in results["orig_baseline_rag"]["rows"]],
                        [r["doc"][mk] for r in results["improved_okf_full"]["rows"]],
                    )
                    for mk in metric_keys
                },
            },
            "improved_okf_full_vs_orig_okf": {
                "chunk": {
                    mk: sig_stats(
                        [r["chunk"][mk] for r in results["orig_okf_rag"]["rows"]],
                        [r["chunk"][mk] for r in results["improved_okf_full"]["rows"]],
                    )
                    for mk in metric_keys
                },
                "doc": {
                    mk: sig_stats(
                        [r["doc"][mk] for r in results["orig_okf_rag"]["rows"]],
                        [r["doc"][mk] for r in results["improved_okf_full"]["rows"]],
                    )
                    for mk in metric_keys
                },
            },
            "improved_okf_full_vs_baseline_diversity": {
                "chunk": {
                    mk: sig_stats(
                        [r["chunk"][mk] for r in results["baseline_rag_diversity"]["rows"]],
                        [r["chunk"][mk] for r in results["improved_okf_full"]["rows"]],
                    )
                    for mk in metric_keys
                },
                "doc": {
                    mk: sig_stats(
                        [r["doc"][mk] for r in results["baseline_rag_diversity"]["rows"]],
                        [r["doc"][mk] for r in results["improved_okf_full"]["rows"]],
                    )
                    for mk in metric_keys
                },
            },
        }

        # Export JSON (without redundant duplicated doc/chunk ID lists inside summary? Keep full per-query for auditability!)
        payload = {
            "benchmark_version": "v2.0",
            "timestamp_utc": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "settings": {
                "k": K,
                "warm_trials": WARM_TRIALS,
                "bootstrap_resamples": N_BOOTSTRAP,
                "permutation_trials": N_PERMUTATIONS,
                "seed": SEED,
                "embedding_model": settings.embedding_model,
                "retrieval_max_chunks_per_doc": settings.retrieval_max_chunks_per_doc,
                "retrieval_doc_diversity_penalty": settings.retrieval_doc_diversity_penalty,
                "retrieval_diversity_min_score_ratio": settings.retrieval_diversity_min_score_ratio,
                "okf_cross_doc_min_sim": settings.okf_cross_doc_min_sim,
                "okf_cross_doc_min_lexical": settings.okf_cross_doc_min_lexical,
                "okf_provenance_min_score": settings.okf_provenance_min_score,
            },
            "corpus_okf_stats": {
                "documents": len(doc_ids),
                "chunks": len(all_chunks),
                "concepts_total": len(concepts),
                "concepts_with_chunk_provenance": concepts_with_prov,
                "relations_total": len(all_rels),
                "intra_document_relations": len(intra_rels),
                "cross_document_relations": len(cross_rels),
                "relations_with_chunk_provenance": rels_with_prov,
                "validation_status_counts": status_counts,
                "cross_document_links_detail": [
                    {
                        "source": r.source_identifier,
                        "target": r.target_identifier,
                        "relation_type": r.relation_type,
                        "weight": r.weight,
                        "evidence_chunk_count": len(r.evidence_chunk_ids or []),
                        "evidence_reference": r.evidence_reference,
                    }
                    for r in cross_rels
                ],
            },
            "configs": results,
            "comparisons": comparisons,
            "diversity_sensitivity_grid": diversity_grid,
        }
        RESULTS_V2_PATH.write_text(json.dumps(payload, indent=2), encoding="utf-8")

        # Export metrics_comparison_v2.csv
        with METRICS_CSV_PATH.open("w", newline="", encoding="utf-8") as f:
            writer = csv.writer(f)
            writer.writerow([
                "config", "chunk_p5", "chunk_r5", "chunk_hr5", "chunk_mrr", "chunk_ndcg5",
                "doc_p5", "doc_r5", "doc_hr5", "doc_mrr", "doc_ndcg5",
                "single_paper_chunk_ndcg5", "cross_paper_chunk_ndcg5", "cross_paper_doc_r5", "cross_paper_doc_ndcg5",
                "mean_latency_ms", "median_latency_ms", "p95_latency_ms", "okf_overhead_mean_ms",
                "okf_queries_enriched", "okf_cross_doc_queries", "okf_expanded_total", "okf_expanded_rel", "okf_expanded_irrel",
                "okf_retained_in_top5_queries", "okf_added_rel_queries", "okf_added_irrel_queries",
            ])
            for name, res in results.items():
                c, d = res["chunk"], res["doc"]
                sp, cp = res["by_scope"]["single_paper"], res["by_scope"]["cross_paper"]
                lat, okf = res["latency"], res["okf_stats"]
                writer.writerow([
                    name, c["precision_at_k"], c["recall_at_k"], c["hit_rate_at_k"], c["mrr"], c["ndcg_at_k"],
                    d["precision_at_k"], d["recall_at_k"], d["hit_rate_at_k"], d["mrr"], d["ndcg_at_k"],
                    sp["chunk"]["ndcg_at_k"], cp["chunk"]["ndcg_at_k"], cp["doc"]["recall_at_k"], cp["doc"]["ndcg_at_k"],
                    lat["mean_ms"], lat["median_ms"], lat["p95_ms"], lat["okf_overhead_mean_ms"],
                    okf["queries_enriched"], okf["queries_with_cross_doc_rel"], okf["total_expanded_candidates"],
                    okf["expanded_relevant"], okf["expanded_irrelevant"], okf["queries_retained_in_top_k"],
                    okf["queries_added_relevant"], okf["queries_added_irrelevant"],
                ])

        # Export per_query_results_v2.csv
        with PER_QUERY_CSV_PATH.open("w", newline="", encoding="utf-8") as f:
            writer = csv.writer(f)
            writer.writerow([
                "id", "category", "scope", "question",
                "orig_base_p5", "orig_base_r5", "orig_base_mrr", "orig_base_ndcg5", "orig_base_doc_r5",
                "orig_okf_p5", "orig_okf_r5", "orig_okf_ndcg5", "orig_okf_exp_rel", "orig_okf_exp_irrel",
                "base_div_r5", "base_div_ndcg5", "base_div_doc_r5",
                "imp_okf_p5", "imp_okf_r5", "imp_okf_hr5", "imp_okf_mrr", "imp_okf_ndcg5", "imp_okf_doc_r5",
                "imp_okf_enriched", "imp_okf_cross_doc_rels", "imp_okf_exp_rel", "imp_okf_exp_irrel",
                "imp_okf_retained", "imp_okf_latency_ms", "delta_ndcg5_vs_orig_base", "delta_doc_r5_vs_orig_base",
            ])
            for i in range(len(queries)):
                rb = results["orig_baseline_rag"]["rows"][i]
                ro = results["orig_okf_rag"]["rows"][i]
                rd = results["baseline_rag_diversity"]["rows"][i]
                ri = results["improved_okf_full"]["rows"][i]
                writer.writerow([
                    ri["id"], ri["category"], ri["scope"], ri["question"],
                    rb["chunk"]["precision_at_k"], rb["chunk"]["recall_at_k"], rb["chunk"]["mrr"], rb["chunk"]["ndcg_at_k"], rb["doc"]["recall_at_k"],
                    ro["chunk"]["precision_at_k"], ro["chunk"]["recall_at_k"], ro["chunk"]["ndcg_at_k"], ro["okf_expanded_relevant"], ro["okf_expanded_irrelevant"],
                    rd["chunk"]["recall_at_k"], rd["chunk"]["ndcg_at_k"], rd["doc"]["recall_at_k"],
                    ri["chunk"]["precision_at_k"], ri["chunk"]["recall_at_k"], ri["chunk"]["hit_rate_at_k"], ri["chunk"]["mrr"], ri["chunk"]["ndcg_at_k"], ri["doc"]["recall_at_k"],
                    ri["okf_enriched"], ri["okf_cross_doc_rels"], ri["okf_expanded_relevant"], ri["okf_expanded_irrelevant"],
                    ri["okf_retained_in_top_k"], ri["latency_ms"],
                    round(ri["chunk"]["ndcg_at_k"] - rb["chunk"]["ndcg_at_k"], 4),
                    round(ri["doc"]["recall_at_k"] - rb["doc"]["recall_at_k"], 4),
                ])

        render_comparison_chart(results, CHART_PATH)
        print(f"\nSaved:\n  {RESULTS_V2_PATH}\n  {METRICS_CSV_PATH}\n  {PER_QUERY_CSV_PATH}\n  {CHART_PATH}")
        print("\n=== DIVERSITY SENSITIVITY GRID ===")
        for g in diversity_grid:
            print(
                f"  mpd={g['max_chunks_per_doc']} pen={g['doc_diversity_penalty']:.2f} | "
                f"C-P@5={g['chunk']['precision_at_k']:.4f} C-R@5={g['chunk']['recall_at_k']:.4f} "
                f"C-MRR={g['chunk']['mrr']:.4f} C-nDCG@5={g['chunk']['ndcg_at_k']:.4f} | "
                f"D-R@5={g['doc']['recall_at_k']:.4f} | SP-nDCG={g['single_paper_chunk_ndcg5']:.4f} "
                f"CP-nDCG={g['cross_paper_chunk_ndcg5']:.4f} CP-D-R@5={g['cross_paper_doc_recall5']:.4f} "
                f"CP-docs={g['cross_paper_avg_docs']:.2f}"
            )
        print("\n=== STATISTICAL SIGNIFICANCE (improved_okf_full vs orig_baseline_rag) ===")
        print(json.dumps(comparisons["improved_okf_full_vs_orig_baseline"], indent=2))

    await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
