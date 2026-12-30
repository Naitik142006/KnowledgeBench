"""Fair, reproducible V3 benchmark evaluating Query-Intent-Gated Document Diversity.

Compares 5 pipelines on the EXACT SAME 28 queries (eval_queries_v1.json), 6 full PDFs
(bench_corpus.db, 183 chunks), BAAI/bge-small-en-v1.5 embeddings, and strict K=5:

1. orig_baseline_rag          - Standard Hybrid RAG (no diversity, no OKF)
2. orig_okf_rag               - Original OKF v1 (intra-doc only, blind whole-doc scan, no diversity)
3. v2_okf_no_diversity        - V2 improved OKF (cross-doc + chunk provenance, NO diversity)
4. v2_okf_unconditional_div   - V2 improved OKF + unconditional diversity (mpd=3, pen=0.08)
5. v3_okf_intent_gated        - V3 improved OKF + deterministic intent-gated diversity (no ground-truth labels!)

Produces:
- benchmarks/results_v3.json
- benchmarks/metrics_comparison_v3.csv
- benchmarks/per_query_results_v3.csv
- benchmarks/benchmark_comparison_v3.png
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
RESULTS_V3_PATH = BASE / "results_v3.json"
METRICS_CSV_PATH = BASE / "metrics_comparison_v3.csv"
PER_QUERY_CSV_PATH = BASE / "per_query_results_v3.csv"
CHART_PATH = BASE / "benchmark_comparison_v3.png"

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
from app.services.okf.enrichment import OKFEnrichmentResult, _lexical_concept_match, enrich_with_okf
from app.services.okf.linker import CROSS_DOC_LINK_PREFIX
from app.services.rag.embedder import embed_query
from app.services.rag.intent_gate import evaluate_diversity_gate
from app.services.rag.search import (
    RankedChunk,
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


def render_v3_chart(results: Dict[str, Any], out_path: Path) -> None:
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    import numpy as np

    cfgs = [
        ("orig_baseline_rag", "Original\nHybrid RAG"),
        ("orig_okf_rag", "Original\nOKF (v1)"),
        ("v2_okf_no_diversity", "V2 OKF\n(No Diversity)"),
        ("v2_okf_unconditional_div", "V2 Uncond.\nDiversity"),
        ("v3_okf_intent_gated", "V3 Intent-\nGated OKF"),
    ]
    colors = ["#64748b", "#f59e0b", "#8b5cf6", "#ef4444", "#10b981"]

    fig, axes = plt.subplots(1, 3, figsize=(16.5, 5.5), dpi=160)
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

    # Panel 1: All Queries (n=28, Chunk-level K=5)
    mkeys = ["precision_at_k", "recall_at_k", "hit_rate_at_k", "mrr", "ndcg_at_k"]
    mnames = ["P@5", "R@5", "HR@5", "MRR", "nDCG@5"]
    x1 = np.arange(len(mnames))
    w = 0.16
    for idx, (k, lbl) in enumerate(cfgs):
        vals = [results[k]["all"]["chunk"][mk] for mk in mkeys]
        axes[0].bar(x1 + (idx - 2) * w, vals, width=w, color=colors[idx], label=lbl.replace("\n", " "))
    axes[0].set_title("All Queries (n=28, Chunk K=5)", color="#f8fafc", fontsize=11, fontweight="bold", pad=10)
    axes[0].set_xticks(x1)
    axes[0].set_xticklabels(mnames, color="#e2e8f0")
    axes[0].set_ylim(0, 1.08)
    axes[0].set_ylabel("Score", color="#cbd5e1")

    # Panel 2: Single-Doc vs Cross-Doc vs Multi-Hop (key slices)
    slices = [
        ("Single-Doc\nChunk nDCG@5", lambda r: r["single_document"]["chunk"]["ndcg_at_k"]),
        ("Single-Doc\nChunk R@5", lambda r: r["single_document"]["chunk"]["recall_at_k"]),
        ("Multi-Hop\nChunk nDCG@5", lambda r: r["multi_hop"]["chunk"]["ndcg_at_k"]),
        ("Cross-Paper\nDoc R@5", lambda r: r["cross_document"]["doc"]["recall_at_k"]),
    ]
    x2 = np.arange(len(slices))
    for idx, (k, _) in enumerate(cfgs):
        vals = [fn(results[k]) for _, fn in slices]
        axes[1].bar(x2 + (idx - 2) * w, vals, width=w, color=colors[idx])
    axes[1].set_title("Single-Doc vs. Multi-Hop vs. Cross-Paper", color="#f8fafc", fontsize=11, fontweight="bold", pad=10)
    axes[1].set_xticks(x2)
    axes[1].set_xticklabels([s[0] for s in slices], color="#e2e8f0", fontsize=8.3)
    axes[1].set_ylim(0, 1.12)

    # Panel 3: Warm Retrieval Latency (Mean & P95, ms)
    x3 = np.arange(len(cfgs))
    means = [results[k]["latency"]["mean_ms"] for k, _ in cfgs]
    p95s = [results[k]["latency"]["p95_ms"] for k, _ in cfgs]
    axes[2].bar(x3 - 0.18, means, width=0.35, color="#38bdf8", label="Mean ms")
    axes[2].bar(x3 + 0.18, p95s, width=0.35, color="#f472b6", label="P95 ms")
    for i, (mn, p9) in enumerate(zip(means, p95s)):
        axes[2].text(i - 0.18, mn + 2, f"{mn:.0f}", ha="center", va="bottom", color="#e2e8f0", fontsize=7.5)
        axes[2].text(i + 0.18, p9 + 2, f"{p9:.0f}", ha="center", va="bottom", color="#e2e8f0", fontsize=7.5)
    axes[2].set_title("Warm Retrieval Latency (ms)", color="#f8fafc", fontsize=11, fontweight="bold", pad=10)
    axes[2].set_xticks(x3)
    axes[2].set_xticklabels([l for _, l in cfgs], color="#e2e8f0", fontsize=7.8)
    axes[2].set_ylabel("Latency (ms)", color="#cbd5e1")
    axes[2].legend(frameon=False, labelcolor="#e2e8f0", fontsize=8.5, loc="upper left")

    handles, leg_labels = axes[0].get_legend_handles_labels()
    fig.legend(
        handles, leg_labels, loc="lower center", ncol=5, frameon=False,
        labelcolor="#e2e8f0", fontsize=8.5, bbox_to_anchor=(0.5, 0.01),
    )
    fig.suptitle(
        "KnowledgeBench V3 Benchmark: Query-Intent-Gated Document Diversity (K=5)",
        color="#f8fafc", fontsize=13.5, fontweight="bold", y=0.97,
    )
    plt.tight_layout(rect=[0, 0.08, 1, 0.92])
    plt.savefig(out_path, dpi=160, facecolor=fig.get_facecolor())
    plt.close(fig)


async def eval_pipeline(
    name: str,
    queries: List[Dict[str, Any]],
    qvecs: List[List[float]],
    doc_ids: List[uuid.UUID],
    concepts: List[OKFConcept],
    intra_rels: List[OKFRelation],
    chunks_by_doc: Dict[uuid.UUID, List[DocumentChunk]],
    db: AsyncSession,
    mode: str,  # orig_base | orig_okf | v2_no_div | v2_uncond | v3_gated
) -> Dict[str, Any]:
    all_lats: List[float] = []
    all_gate_lats: List[float] = []
    last_rows: List[Dict[str, Any]] = []

    for _ in range(WARM_TRIALS):
        rows = []
        for q, qvec in zip(queries, qvecs):
            t0 = time.perf_counter()
            gate_ms = 0.0
            div_enabled = False
            div_reasons: List[str] = []
            enr = OKFEnrichmentResult()

            if mode == "orig_base":
                final_chunks, _ = await hybrid_retrieve_chunks(
                    q["question"], qvec, doc_ids, db, top_k=K,
                    max_chunks_per_doc=0, doc_diversity_penalty=0.0,
                )
                base_ids = {rc.chunk.id for rc in final_chunks}
            elif mode == "orig_okf":
                base_top, _ = await hybrid_retrieve_chunks(
                    q["question"], qvec, doc_ids, db, top_k=K,
                    max_chunks_per_doc=0, doc_diversity_penalty=0.0,
                )
                base_ids = {rc.chunk.id for rc in base_top}
                enr = await run_legacy_v1_okf(
                    q["question"], qvec, doc_ids, base_ids, concepts, intra_rels, chunks_by_doc
                )
                final_chunks = _merge_and_rerank_fixed_k(
                    q["question"], base_top, enr.expanded_chunks, k=K,
                    max_chunks_per_doc=0, doc_diversity_penalty=0.0,
                )
            elif mode == "v2_no_div":
                base_top, _ = await hybrid_retrieve_chunks(
                    q["question"], qvec, doc_ids, db, top_k=K,
                    max_chunks_per_doc=0, doc_diversity_penalty=0.0,
                )
                base_ids = {rc.chunk.id for rc in base_top}
                enr = await enrich_with_okf(
                    q["question"], qvec, doc_ids, base_ids, db, use_chunk_provenance=True,
                )
                final_chunks = _merge_and_rerank_fixed_k(
                    q["question"], base_top, enr.expanded_chunks, k=K,
                    max_chunks_per_doc=0, doc_diversity_penalty=0.0,
                )
            elif mode == "v2_uncond":
                div_enabled = True
                div_reasons = ["mode_always"]
                base_top, _ = await hybrid_retrieve_chunks(
                    q["question"], qvec, doc_ids, db, top_k=K,
                    max_chunks_per_doc=settings.retrieval_max_chunks_per_doc,
                    doc_diversity_penalty=settings.retrieval_doc_diversity_penalty,
                    diversity_min_score_ratio=settings.retrieval_diversity_min_score_ratio,
                )
                base_ids = {rc.chunk.id for rc in base_top}
                enr = await enrich_with_okf(
                    q["question"], qvec, doc_ids, base_ids, db, use_chunk_provenance=True,
                )
                final_chunks = _merge_and_rerank_fixed_k(
                    q["question"], base_top, enr.expanded_chunks, k=K,
                    max_chunks_per_doc=settings.retrieval_max_chunks_per_doc,
                    doc_diversity_penalty=settings.retrieval_doc_diversity_penalty,
                    diversity_min_score_ratio=settings.retrieval_diversity_min_score_ratio,
                )
            elif mode == "v3_gated":
                # Pure relevance candidate pool first (ZERO ground truth!)
                raw_pool, _ = await hybrid_retrieve_chunks(
                    q["question"], qvec, doc_ids, db, top_k=18,
                    max_chunks_per_doc=0, doc_diversity_penalty=0.0,
                )
                base_top = raw_pool[:K]
                base_ids = {rc.chunk.id for rc in base_top}
                enr = await enrich_with_okf(
                    q["question"], qvec, doc_ids, base_ids, db, use_chunk_provenance=True,
                )
                t_g0 = time.perf_counter()
                decision = evaluate_diversity_gate(
                    question=q["question"],
                    okf_activated_concepts=enr.activated_concepts,
                    okf_cross_doc_relations=enr.cross_doc_relations_used,
                    query_metadata=None,  # NEVER pass ground-truth scope labels!
                    mode="auto",
                )
                gate_ms = (time.perf_counter() - t_g0) * 1000
                div_enabled = decision.enable_diversity
                div_reasons = decision.reasons
                if decision.enable_diversity:
                    final_chunks = _merge_and_rerank_fixed_k(
                        q["question"], raw_pool, enr.expanded_chunks, k=K,
                        max_chunks_per_doc=decision.max_chunks_per_doc,
                        doc_diversity_penalty=decision.doc_diversity_penalty,
                        diversity_min_score_ratio=decision.diversity_min_score_ratio,
                    )
                else:
                    final_chunks = _merge_and_rerank_fixed_k(
                        q["question"], base_top, enr.expanded_chunks, k=K,
                        max_chunks_per_doc=0, doc_diversity_penalty=0.0,
                    )
            else:
                raise ValueError(mode)

            lat_ms = (time.perf_counter() - t0) * 1000
            all_lats.append(lat_ms)
            all_gate_lats.append(gate_ms)

            rel_chunks = set(q["relevant_chunk_ids"])
            rel_docs = set(q["relevant_document_ids"])
            c_grades = {cid: float(q["relevance_grades"][cid]) for cid in rel_chunks}
            d_grades = {did: float(q["relevance_grades"][did]) for did in rel_docs}

            got_chunks = [str(rc.chunk.id) for rc in final_chunks[:K]]
            got_docs = _dedup_doc_ids(final_chunks)[:K]
            exp_ids = [str(rc.chunk.id) for rc in enr.expanded_chunks]

            rows.append({
                "id": q["id"],
                "category": q["category"],
                "scope": q["scope"],
                "question": q["question"],
                "diversity_enabled": div_enabled,
                "diversity_reasons": div_reasons,
                "okf_enriched": enr.is_enriched,
                "okf_cross_doc_rels": enr.cross_doc_relations_used,
                "okf_expanded_count": len(exp_ids),
                "okf_expanded_rel": sum(1 for cid in exp_ids if cid in rel_chunks),
                "okf_expanded_irrel": sum(1 for cid in exp_ids if cid not in rel_chunks),
                "unique_docs_in_top_k": len(got_docs),
                "latency_ms": round(lat_ms, 3),
                "gate_latency_ms": round(gate_ms, 4),
                "chunk": _score_ranking(got_chunks, rel_chunks, c_grades, K),
                "doc": _score_ranking(got_docs, rel_docs, d_grades, K),
            })
        last_rows = rows

    def _slice(pred) -> Dict[str, Any]:
        sub = [r for r in last_rows if pred(r)]
        return {
            "count": len(sub),
            "diversity_activated": sum(1 for r in sub if r["diversity_enabled"]),
            "chunk": _agg([r["chunk"] for r in sub]),
            "doc": _agg([r["doc"] for r in sub]),
        }

    return {
        "name": name,
        "all": _slice(lambda r: True),
        "single_document": _slice(lambda r: r["scope"] == "single_paper"),
        "cross_document": _slice(lambda r: r["scope"] == "cross_paper"),
        "multi_hop": _slice(lambda r: r["category"] == "multi_hop"),
        "latency": {
            "mean_ms": round(statistics.mean(all_lats), 3),
            "median_ms": round(statistics.median(all_lats), 3),
            "p95_ms": percentile(all_lats, 95.0),
            "gate_mean_ms": round(statistics.mean(all_gate_lats), 4),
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
        intra_rels = [r for r in all_rels if not (r.evidence_reference or "").startswith(CROSS_DOC_LINK_PREFIX)]
        cross_rels = [r for r in all_rels if (r.evidence_reference or "").startswith(CROSS_DOC_LINK_PREFIX)]

        chunks_by_doc: Dict[uuid.UUID, List[DocumentChunk]] = {}
        for ch in all_chunks:
            chunks_by_doc.setdefault(ch.document_id, []).append(ch)

        qvecs = [await embed_query(q["question"]) for q in queries]

        specs = [
            ("orig_baseline_rag", "orig_base"),
            ("orig_okf_rag", "orig_okf"),
            ("v2_okf_no_diversity", "v2_no_div"),
            ("v2_okf_unconditional_div", "v2_uncond"),
            ("v3_okf_intent_gated", "v3_gated"),
        ]
        results: Dict[str, Any] = {}
        for name, mode in specs:
            res = await eval_pipeline(name, queries, qvecs, doc_ids, concepts, intra_rels, chunks_by_doc, db, mode)
            results[name] = res
            ac, ad = res["all"]["chunk"], res["all"]["doc"]
            sp, cp = res["single_document"]["chunk"], res["cross_document"]["doc"]
            mh = res["multi_hop"]["chunk"]
            print(
                f"{name:24s} | ALL P@5={ac['precision_at_k']:.4f} R@5={ac['recall_at_k']:.4f} "
                f"HR@5={ac['hit_rate_at_k']:.4f} MRR={ac['mrr']:.4f} nDCG={ac['ndcg_at_k']:.4f} D-R@5={ad['recall_at_k']:.4f} | "
                f"SP-nDCG={sp['ndcg_at_k']:.4f} MH-nDCG={mh['ndcg_at_k']:.4f} CP-D-R@5={cp['recall_at_k']:.4f} | "
                f"act={res['all']['diversity_activated']:2d}/28 | {res['latency']['mean_ms']:.1f}ms (p95={res['latency']['p95_ms']:.1f}ms)"
            )

        # Gate confusion matrix (strictly post-hoc evaluation; gate never saw scope!)
        v3_rows = results["v3_okf_intent_gated"]["rows"]
        tp = [r["id"] for r in v3_rows if r["scope"] == "cross_paper" and r["diversity_enabled"]]
        fn = [r["id"] for r in v3_rows if r["scope"] == "cross_paper" and not r["diversity_enabled"]]
        fp = [r["id"] for r in v3_rows if r["scope"] == "single_paper" and r["diversity_enabled"]]
        tn = [r["id"] for r in v3_rows if r["scope"] == "single_paper" and not r["diversity_enabled"]]
        gate_audit = {
            "total_activated": len(tp) + len(fp),
            "true_positives": tp,
            "false_negatives_missed": fn,
            "false_positives": fp,
            "true_negatives_count": len(tn),
            "precision": round(len(tp) / max(1, len(tp) + len(fp)), 4),
            "recall": round(len(tp) / max(1, len(tp) + len(fn)), 4),
            "false_positive_details": [
                {"id": r["id"], "reasons": r["diversity_reasons"], "question": r["question"]}
                for r in v3_rows if r["id"] in fp
            ],
            "false_negative_details": [
                {"id": r["id"], "reasons": r["diversity_reasons"], "question": r["question"]}
                for r in v3_rows if r["id"] in fn
            ],
            "true_positive_details": [
                {"id": r["id"], "reasons": r["diversity_reasons"], "question": r["question"]}
                for r in v3_rows if r["id"] in tp
            ],
        }

        mkeys = ["precision_at_k", "recall_at_k", "hit_rate_at_k", "mrr", "ndcg_at_k"]
        comparisons = {
            "v3_vs_orig_baseline": {
                "chunk": {
                    mk: sig_stats(
                        [r["chunk"][mk] for r in results["orig_baseline_rag"]["rows"]],
                        [r["chunk"][mk] for r in v3_rows],
                    )
                    for mk in mkeys
                },
                "doc": {
                    mk: sig_stats(
                        [r["doc"][mk] for r in results["orig_baseline_rag"]["rows"]],
                        [r["doc"][mk] for r in v3_rows],
                    )
                    for mk in mkeys
                },
            },
            "v3_vs_v2_unconditional": {
                "chunk": {
                    mk: sig_stats(
                        [r["chunk"][mk] for r in results["v2_okf_unconditional_div"]["rows"]],
                        [r["chunk"][mk] for r in v3_rows],
                    )
                    for mk in mkeys
                },
                "doc": {
                    mk: sig_stats(
                        [r["doc"][mk] for r in results["v2_okf_unconditional_div"]["rows"]],
                        [r["doc"][mk] for r in v3_rows],
                    )
                    for mk in mkeys
                },
            },
        }

        provenance_audit = {
            "concepts_total": len(concepts),
            "concepts_with_chunk_provenance": sum(1 for c in concepts if c.source_chunk_ids),
            "relations_total": len(all_rels),
            "intra_doc_relations": len(intra_rels),
            "cross_doc_relations": len(cross_rels),
            "relations_with_chunk_provenance": sum(1 for r in all_rels if r.evidence_chunk_ids),
            "pct_concepts_traceable": round(100.0 * sum(1 for c in concepts if c.source_chunk_ids) / max(1, len(concepts)), 2),
            "pct_relations_traceable": round(100.0 * sum(1 for r in all_rels if r.evidence_chunk_ids) / max(1, len(all_rels)), 2),
        }

        payload = {
            "benchmark_version": "v3.0",
            "timestamp_utc": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "settings": {
                "k": K,
                "warm_trials": WARM_TRIALS,
                "embedding_model": settings.embedding_model,
                "retrieval_diversity_mode": "auto",
                "retrieval_max_chunks_per_doc": settings.retrieval_max_chunks_per_doc,
                "retrieval_doc_diversity_penalty": settings.retrieval_doc_diversity_penalty,
                "retrieval_diversity_min_score_ratio": settings.retrieval_diversity_min_score_ratio,
                "ground_truth_used_in_gating": False,
            },
            "provenance_audit": provenance_audit,
            "gate_audit": gate_audit,
            "configs": results,
            "comparisons": comparisons,
        }
        RESULTS_V3_PATH.write_text(json.dumps(payload, indent=2), encoding="utf-8")

        # Write metrics_comparison_v3.csv
        with METRICS_CSV_PATH.open("w", newline="", encoding="utf-8") as f:
            writer = csv.writer(f)
            writer.writerow([
                "config", "slice", "n", "diversity_activated",
                "chunk_p5", "chunk_r5", "chunk_hr5", "chunk_mrr", "chunk_ndcg5",
                "doc_p5", "doc_r5", "doc_hr5", "doc_mrr", "doc_ndcg5",
                "mean_latency_ms", "median_latency_ms", "p95_latency_ms", "gate_mean_ms",
            ])
            for name, res in results.items():
                for sl_name in ("all", "single_document", "cross_document", "multi_hop"):
                    sl = res[sl_name]
                    c, d = sl["chunk"], sl["doc"]
                    lat = res["latency"]
                    writer.writerow([
                        name, sl_name, sl["count"], sl["diversity_activated"],
                        c["precision_at_k"], c["recall_at_k"], c["hit_rate_at_k"], c["mrr"], c["ndcg_at_k"],
                        d["precision_at_k"], d["recall_at_k"], d["hit_rate_at_k"], d["mrr"], d["ndcg_at_k"],
                        lat["mean_ms"], lat["median_ms"], lat["p95_ms"], lat["gate_mean_ms"],
                    ])

        # Write per_query_results_v3.csv
        with PER_QUERY_CSV_PATH.open("w", newline="", encoding="utf-8") as f:
            writer = csv.writer(f)
            writer.writerow([
                "id", "category", "scope", "question",
                "v3_diversity_enabled", "v3_diversity_reasons",
                "orig_base_p5", "orig_base_r5", "orig_base_ndcg5", "orig_base_doc_r5",
                "v2_uncond_p5", "v2_uncond_r5", "v2_uncond_ndcg5", "v2_uncond_doc_r5",
                "v3_p5", "v3_r5", "v3_hr5", "v3_mrr", "v3_ndcg5", "v3_doc_r5",
                "v3_unique_docs", "v3_latency_ms", "v3_delta_ndcg_vs_orig_base", "v3_delta_doc_r5_vs_orig_base",
            ])
            for i in range(len(queries)):
                rb = results["orig_baseline_rag"]["rows"][i]
                ru = results["v2_okf_unconditional_div"]["rows"][i]
                rv = v3_rows[i]
                writer.writerow([
                    rv["id"], rv["category"], rv["scope"], rv["question"],
                    rv["diversity_enabled"], "|".join(rv["diversity_reasons"]),
                    rb["chunk"]["precision_at_k"], rb["chunk"]["recall_at_k"], rb["chunk"]["ndcg_at_k"], rb["doc"]["recall_at_k"],
                    ru["chunk"]["precision_at_k"], ru["chunk"]["recall_at_k"], ru["chunk"]["ndcg_at_k"], ru["doc"]["recall_at_k"],
                    rv["chunk"]["precision_at_k"], rv["chunk"]["recall_at_k"], rv["chunk"]["hit_rate_at_k"], rv["chunk"]["mrr"], rv["chunk"]["ndcg_at_k"], rv["doc"]["recall_at_k"],
                    rv["unique_docs_in_top_k"], rv["latency_ms"],
                    round(rv["chunk"]["ndcg_at_k"] - rb["chunk"]["ndcg_at_k"], 4),
                    round(rv["doc"]["recall_at_k"] - rb["doc"]["recall_at_k"], 4),
                ])

        render_v3_chart(results, CHART_PATH)
        print("\n=== GATE AUDIT (ZERO GROUND-TRUTH LEAKAGE) ===")
        print(json.dumps(gate_audit, indent=2))
        print("\n=== PROVENANCE AUDIT ===")
        print(json.dumps(provenance_audit, indent=2))
        print("\n=== V3 vs ORIGINAL BASELINE RAG ===")
        print(json.dumps(comparisons["v3_vs_orig_baseline"], indent=2))
        print("\n=== V3 vs V2 UNCONDITIONAL DIVERSITY ===")
        print(json.dumps(comparisons["v3_vs_v2_unconditional"], indent=2))

    await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
