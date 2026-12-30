# KnowledgeBench Fair Retrieval Benchmark: Baseline Hybrid RAG vs. OKF-Enriched Hybrid RAG

**Date:** 2026-12-28 · **Version:** `v1.0` · **Status:** Completed & Verified  
**Primary Result:** **OKF-Enriched Hybrid RAG did NOT improve retrieval quality over Baseline Hybrid RAG at strict fixed `K=5`** (`Δ = 0.0000`, 95% CI `[0.0000, 0.0000]`, `p = 1.0` across all 5 chunk- and document-level metrics), while adding **`+32.82 ms` (`+36.64%`)** mean warm retrieval latency. By contrast, **Hybrid RRF (Vector + Keyword)** *did* outperform both Vector-only (**+11.8% nDCG@5**) and Keyword-only (**+16.0% nDCG@5**).

---

## 1. Executive Summary

This experiment evaluates whether KnowledgeBench's current **Open Knowledge Format (OKF)** enrichment layer genuinely improves retrieval performance over **Standard Hybrid RAG** when tested under strictly fair, apples-to-apples conditions (`K=5`, identical corpus, identical embeddings, identical reranker/deduplication, and independently verified ground truth).

| Finding | Result |
|---|---|
| **Baseline Hybrid RRF vs. Vector-only (Chunk nDCG@5)** | **0.5904** vs. 0.5283 (**+11.75%**) |
| **Baseline Hybrid RRF vs. Keyword-only (Chunk nDCG@5)** | **0.5904** vs. 0.5091 (**+15.97%**) |
| **OKF-Enriched vs. Baseline Hybrid RRF (Chunk, strict `K=5`)** | **0.5904** vs. **0.5904** (**0.00%**, `p = 1.0`, **0 wins / 0 losses / 28 ties**) |
| **OKF-Enriched Latency Overhead (warm mean, n=84 obs)** | **+32.82 ms** (`89.58 ms → 122.40 ms`, **+36.64%**) |
| **OKF Expanded Pool Precision** | **3 / 51 (5.9%)** relevant; **48 / 51 (94.1%)** irrelevant |
| **Cross-Document Relations in Corpus** | **0 / 50** (all 50 validated relations are intra-document) |
| **Old Buggy Benchmark Inflation (`K + len(expanded)` = 6.82 avg slots)** | Fake **+5.2%** Recall (`0.6810 → 0.7167`), Precision crashed **-22.2%** (`0.3143 → 0.2446`) |
| **Biggest Unsolved Failure Mode** | `cross_paper` Doc-level Recall@5 = **0.5000** (all 5 chunks from only 1 of 2 required papers) |

**Verdict:** Do **not** claim OKF improves retrieval in its current implementation. Keep OKF honest as a **structured knowledge representation & explainability layer** until cross-document concept merging, chunk-level provenance traversal, and document-diversity reranking are implemented and re-benchmarked.

---

## 2. Fairness Audit & Fixes Applied to `benchmark.py`

Before running the benchmark, three evaluation flaws were identified and fixed in [`backend/app/services/evaluation/benchmark.py`](../app/services/evaluation/benchmark.py):

1. **Removed unfair extra retrieval slots:** Previously, Pipeline B was scored at `k + len(enrichment.expanded_chunks)` (up to 8 slots, mean **6.82**) against Pipeline A's strict `k=5`. Now both pass through `_merge_and_rerank_fixed_k()` and are strictly capped at **`K=5`**.
2. **Identical reranking & deduplication:** Previously, OKF chunks were blindly appended without entering `rerank_and_deduplicate()`. Now OKF candidates compete directly against baseline candidates using the exact same `0.50*vector + 0.25*keyword + 0.15*norm_rrf + 0.10*bigram` scoring formula and Jaccard (`>0.78`) deduplication.
3. **Expanded metrics & chunk-level grading:** Added `hit_rate_at_k`, graded exponential `ndcg_at_k` (`2^rel - 1`), `percentage_improvement()`, `percentile()` (P95), mean/median/P95 latency, chunk-level **and** document-level evaluation, and per-query OKF activation / added-relevant / added-irrelevant accounting.

Verified via unit tests: `backend/tests/unit/test_evaluation_benchmark.py` (**5/5** passed) and full suite `python -m pytest -q` (**43/43** passed in 8.35s).

---

## 3. Experimental Setup & Corpus

- **Isolated DB:** [`backend/benchmarks/bench_corpus.db`](bench_corpus.db) (SQLite + `BAAI/bge-small-en-v1.5` via FastEmbed; developer `knowledgebench.db` untouched).
- **Manifest:** [`backend/benchmarks/corpus_manifest.json`](corpus_manifest.json)
- **Retrieval mode:** `sqlite_hybrid_rrf` (`candidate_k=24`, RRF `k=60`, Jaccard dedup `0.78`).
- **Production OKF gate:** `sim >= 0.80 OR (sim >= 0.72 AND lex >= 0.30)`, `min_expanded_chunk_score = 0.65`, `max_expanded_chunks = 3`.
- **Trials:** 1 cold-start measurement + **3 warm trials** across all 28 queries (**84 pooled warm observations**). Rankings were **100% deterministic** across all 3 warm trials.
- **Statistical testing:** Paired bootstrap **95% CI** (`10,000` resamples, seed `42`) + two-sided paired sign-flip permutation test (`10,000` permutations, seed `42`).

### 3.1 Corpus Summary (6 Full-PDF arXiv Papers, 53 Pages, 183 Chunks)

| Topic | arXiv ID | Title | Pages | Chunks | Concepts | Validated Rels | OKF Time |
|---|---|---|---:|---:|---:|---:|---:|
| `world_models` | `2603.04715v1` | Probabilistic Dreaming for World Models | 5 | 15 | 8 | 8 | 4.54 s |
| `world_models` | `2610.03713v2` | What Should World Models Forget? Stratified Retention for Continual Adaptation | 13 | 45 | 9 | 9 | 45.11 s |
| `rag` | `2401.15391v1` | MultiHop-RAG: Benchmarking Retrieval-Augmented Generation for Multi-Hop Queries | 14 | 43 | 8 | 8 | 56.36 s |
| `rag` | `2504.13684v1` | Intelligent Interaction Strategies for Context-Aware Cognitive Augmentation | 8 | 25 | 8 | 9 | 51.29 s |
| `ai_agents` | `2510.09567v1` | Safe, Untrusted, "Proof-Carrying" AI Agents: toward the agentic lakehouse | 5 | 22 | 11 | 11 | 49.44 s |
| `ai_agents` | `2511.02841v2` | AI Agents with Decentralized Identifiers and Verifiable Credentials | 8 | 33 | 6 | 5 | 55.86 s |
| **Total** | **6 papers** | | **53** | **183** | **50** | **50** | **262.60 s** |

### 3.2 Independently Verified Test Set (`eval_queries_v1.json`)

28 questions authored directly from verified source-paper passages (**zero retrieval-output leakage**), with every chunk UUID programmatically resolved from `corpus_manifest.json` and asserted present in `bench_corpus.db` by [`build_eval_queries.py`](build_eval_queries.py).

- **Categories:** `direct_factual` (**5**), `semantic` (**5**, paraphrased low-lexical-overlap), `relationship` (**10**), `multi_hop` (**8** — 4 intra-paper + 4 cross-paper).
- **Scopes:** `single_paper` (**24**), `cross_paper` (**4**).
- **Relevance grades:** `2` = direct core answer chunk; `1` = supporting context chunk; `0` = not designated relevant.

---

## 4. Main Results: Baseline Hybrid RAG vs. OKF-Enriched Hybrid RAG (`K=5`)

### 4.1 Overall Chunk-Level Metrics (Paired Significance, `n=28`)

| Metric | Baseline RAG | OKF-Enriched RAG | Abs Diff | % Improvement | 95% Bootstrap CI | Permutation `p` | Significant (`p<0.05`)? | W / L / T |
|---|---:|---:|---:|---:|---|---:|:---:|:---:|
| **Precision@5** | 0.3143 | 0.3143 | 0.0000 | 0.00% | `[0.0000, 0.0000]` | 1.0000 | No | 0 / 0 / 28 |
| **Recall@5** | 0.6810 | 0.6810 | 0.0000 | 0.00% | `[0.0000, 0.0000]` | 1.0000 | No | 0 / 0 / 28 |
| **Hit Rate@5** | 0.9286 | 0.9286 | 0.0000 | 0.00% | `[0.0000, 0.0000]` | 1.0000 | No | 0 / 0 / 28 |
| **MRR** | 0.7143 | 0.7143 | 0.0000 | 0.00% | `[0.0000, 0.0000]` | 1.0000 | No | 0 / 0 / 28 |
| **nDCG@5** | 0.5904 | 0.5904 | 0.0000 | 0.00% | `[0.0000, 0.0000]` | 1.0000 | No | 0 / 0 / 28 |

### 4.2 Overall Document-Level Metrics (Paired Significance, `n=28`)

| Metric | Baseline RAG | OKF-Enriched RAG | Abs Diff | % Improvement | 95% Bootstrap CI | Permutation `p` | Significant (`p<0.05`)? | W / L / T |
|---|---:|---:|---:|---:|---|---:|:---:|:---:|
| **Precision@5** | 0.9583 | 0.9583 | 0.0000 | 0.00% | `[0.0000, 0.0000]` | 1.0000 | No | 0 / 0 / 28 |
| **Recall@5** | 0.9286 | 0.9286 | 0.0000 | 0.00% | `[0.0000, 0.0000]` | 1.0000 | No | 0 / 0 / 28 |
| **Hit Rate@5** | 1.0000 | 1.0000 | 0.0000 | 0.00% | `[0.0000, 0.0000]` | 1.0000 | No | 0 / 0 / 28 |
| **MRR** | 1.0000 | 1.0000 | 0.0000 | 0.00% | `[0.0000, 0.0000]` | 1.0000 | No | 0 / 0 / 28 |
| **nDCG@5** | 0.9447 | 0.9447 | 0.0000 | 0.00% | `[0.0000, 0.0000]` | 1.0000 | No | 0 / 0 / 28 |

### 4.3 Per-Category Breakdown (Chunk-Level, `K=5`)

*(OKF deltas were `0.0000` in every category, so baseline and OKF values are identical.)*

| Category | Queries (`n`) | OKF Activated | P@5 | R@5 | Hit Rate@5 | MRR | nDCG@5 |
|---|---:|---:|---:|---:|---:|---:|---:|
| `direct_factual` | 5 | 2 | 0.2000 | 0.9000 | 1.0000 | 0.9000 | 0.9043 |
| `semantic` | 5 | 1 | 0.2400 | 0.5333 | 0.8000 | 0.3667 | 0.2903 |
| `relationship` | 10 | 8 | 0.4000 | 0.8333 | 1.0000 | 0.7667 | 0.7062 |
| `multi_hop` | 8 | 6 | 0.3250 | 0.4458 | 0.8750 | 0.7500 | 0.4371 |

### 4.4 Single-Paper vs. Cross-Paper Breakdown (`K=5`)

| Scope | Queries (`n`) | OKF Activated | Chunk P@5 | Chunk R@5 | Chunk HR@5 | Chunk nDCG@5 | Doc R@5 | Doc nDCG@5 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `single_paper` | 24 | 14 | 0.3333 | 0.7569 | 0.9583 | 0.6430 | **1.0000** | **1.0000** |
| `cross_paper` | 4 | 3 | 0.2000 | **0.2250** | 0.7500 | **0.2751** | **0.5000** | **0.6131** |

Every single `cross_paper` query (`mh_05`–`mh_08`) retrieved all 5 chunks from only **1 of the 2 required papers** (`Doc R@5 = 0.5000`).

---

## 5. Latency Results (Cold-Start vs. Warm Cache)

### 5.1 Cold-Start (Trial 0, `df_01`, fresh FastEmbed load)

| Component | Latency (ms) |
|---|---:|
| FastEmbed query embedding cold init (`BAAI/bge-small-en-v1.5`) | 2,102.993 ms |
| Baseline Hybrid RAG retrieval (cold) | 105.143 ms |
| OKF Enrichment overhead (cold) | 18.475 ms |
| OKF-Enriched total retrieval (cold, excl. embed init) | 123.618 ms |

### 5.2 Warm Cache (Pooled Across 3 Warm Trials, `n = 84` Observations)

| Pipeline | Mean (ms) | Median (ms) | P95 (ms) | Delta vs. Baseline |
|---|---:|---:|---:|---:|
| **Baseline Hybrid RAG** | 89.576 | 94.723 | 101.300 | — |
| **OKF-Enriched Hybrid RAG** | 122.396 | 121.906 | 146.069 | **+32.820 ms (+36.64%)** |
| **OKF Overhead Only** | 32.820 | 33.890 | 49.150 | — |

---

## 6. OKF-Specific Statistics & Diagnostics

| Statistic | Value |
|---|---:|
| Concepts extracted / kept | 50 / 50 |
| Raw relations extracted | 50 |
| Validated / weak_evidence / unvalidated / dropped | **50 / 0 / 0 / 0** |
| Intra-document relations | **50 (100%)** |
| Cross-document relations | **0 (0%)** |
| Manifest extraction errors / validation warnings | `[]` / `0` *(see note below)* |
| Queries where OKF enrichment activated | **17 / 28 (60.7%)** |
| Queries where OKF returned `>=1` expanded chunk candidate | **17 / 28 (60.7%)** |
| Queries where any OKF chunk made it into fixed top-5 | **0 / 28 (0.0%)** |
| Queries where OKF added relevant chunk inside fixed top-5 | **0 / 28 (0.0%)** |
| Queries where OKF added irrelevant chunk inside fixed top-5 | **0 / 28 (0.0%)** |

> **Extraction Robustness Note:** `corpus_manifest.json` recorded `manifest_extraction_errors = []` and `validation_warnings_count = 0`. However, during corpus ingestion, Section 1/3 of `2401.15391v1` emitted a logged warning (`'str' object has no attribute 'get'`) because the extraction LLM returned a bare string inside a JSON list; `extract_okf_bundle()` caught it and still extracted 8 concepts / 8 validated relations from Sections 2–3. Adding `if not isinstance(rc, dict): continue` and `if not isinstance(r, dict): continue` guards at [`backend/app/services/okf/extractor.py:196,203`](../app/services/okf/extractor.py#L196-L203) prevents that edge case.

### 6.1 Quality of the Raw OKF Expanded Candidate Pool (All 51 Candidates)

Even *outside* the fixed top-5 cutoff (i.e., inspecting the 3 chunks returned per activated query):
- **Relevant expanded chunks:** **3 / 51 (5.9%)** — 1 on `rel_04`, 2 on `rel_07`.
- **Irrelevant expanded chunks:** **48 / 51 (94.1%)**.
- **Already inside Hybrid RAG's `candidate_k=24` pool:** **51 / 51 (100.0%)**.
- **Old buggy benchmark comparison (`K + len(expanded)`, mean 6.82 slots):**
  - Recall: `0.6810 → 0.7167` (**fake +5.2% gain** purely from 2 extra uncounted slots!)
  - Precision: `0.3143 → 0.2446` (**-22.2%** degradation)

---

## 7. Ablation Study (8 Variants, Strict Fixed `K=5`)

| Variant | Chunk P@5 | Chunk R@5 | Chunk HR@5 | Chunk MRR | Chunk nDCG@5 | Doc nDCG@5 | Enriched | Retained | +Rel / +Irr | Mean ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `vector_only` | 0.2786 | 0.6155 | 0.8571 | 0.6726 | 0.5283 | 0.9447 | 0 | 0 | 0 / 0 | 17.88 |
| `keyword_only` | 0.2714 | 0.5935 | 0.8929 | 0.6351 | 0.5091 | 0.9862 | 0 | 0 | 0 / 0 | 15.70 |
| **`hybrid_rrf_baseline`** | **0.3143** | **0.6810** | **0.9286** | **0.7143** | **0.5904** | 0.9447 | 0 | 0 | 0 / 0 | **63.57** |
| `okf_lexical_only` | 0.3143 | 0.6810 | 0.9286 | 0.7143 | 0.5904 | 0.9447 | 19 | 0 | 0 / 0 | 75.75 |
| `okf_sem_052` *(old loose gate)* | 0.3143 | 0.6810 | 0.9286 | 0.7143 | 0.5904 | 0.9447 | 28 | 0 | 0 / 0 | 71.21 |
| `okf_sem_072` *(no lexical gate)* | 0.3143 | 0.6810 | 0.9286 | 0.7143 | 0.5904 | 0.9447 | 25 | 0 | 0 / 0 | 69.34 |
| `okf_prod_gated` *(current prod)* | 0.3143 | 0.6810 | 0.9286 | 0.7143 | 0.5904 | 0.9447 | 17 | 0 | 0 / 0 | 66.31 |
| `okf_prod_validated_only` | 0.3143 | 0.6810 | 0.9286 | 0.7143 | 0.5904 | 0.9447 | 17 | 0 | 0 / 0 | 67.55 |

*(Note: `okf_prod_validated_only` matches `okf_prod_gated` because 50/50 relations in `bench_corpus.db` are `validated`.)*

### 7.1 Graph-Boost Sensitivity Check (Canceling `rrf_score=0.0` Penalty)

To verify that `0/28` retention was not solely caused by giving OKF candidates `rrf_score=0.0` inside `_merge_and_rerank_fixed_k()`, we tested adding an artificial additive bonus exclusively to `via_okf` chunks inside fixed `K=5`:

| Graph Boost | Chunk P@5 | Chunk R@5 | Chunk MRR | Chunk nDCG@5 | Queries Changed | Helped (`+rel`) | Hurt (`+irr`) |
|---:|---:|---:|---:|---:|---:|---:|---:|
| `+0.00` | 0.3143 | 0.6810 | 0.7143 | 0.5904 | 0 | 0 | 0 |
| `+0.05` | 0.3143 | 0.6810 | 0.7143 | 0.5904 | 0 | 0 | 0 |
| `+0.10` | 0.3143 | 0.6810 | 0.7143 | 0.5904 | 0 | 0 | 0 |
| **`+0.15`** | **0.3071** | **0.6661** | 0.7143 | **0.5830** | **11** | **1** | **10** |

Forcing OKF-expanded chunks into top-5 via boosting **hurts retrieval** (10 queries worsened vs. 1 improved).

---

## 8. Root-Cause Diagnosis & High-Impact Fixes

Why does current OKF enrichment yield `Δ = 0.0000` (and hurt if boosted)? Three concrete architectural causes:

1. **No cross-document links (`0/50` cross-doc relations):** `extract_okf_bundle()` builds isolated per-paper bundles, so `OKFRelation` never bridges Paper A → Paper B (the exact failure mode where `cross_paper` Doc Recall@5 drops to **`0.5000`**).
2. **Redundant cosine-only chunk scan (`51/51` already in `candidate_k=24`, `94.1%` irrelevant):** `enrich_with_okf()` does not follow chunk-level provenance pointers of connected concepts; it re-scans `neighbor_doc_ids` by cosine similarity to `query_vector`, surfacing passages the baseline reranker already rejected.
3. **Lack of cross-paper diversity in reranking:** Single-paper dominance pushes all 5 top slots onto one paper during comparative multi-hop questions (`mh_05`–`mh_08`).

### Recommended Engineering Roadmap (Re-benchmark After Each!)
1. **Entity resolution / cross-document OKF linking:** Merge identical/high-similarity concepts across documents (e.g., `retrieval-augmented-generation`, `world-model`, `llm-agents`) so graph hops genuinely cross papers.
2. **Chunk-level provenance links:** Store exact `chunk_id` evidence pointers on `OKFConcept` / `OKFRelation` and retrieve **those specific evidence chunks**, rather than re-running cosine search across whole documents.
3. **Per-document diversity / MMR reranking:** Limit single-document dominance when a query spans multiple concepts/papers (directly targets `cross_paper` Doc R@5 = `0.5000`).
4. **Harden `extractor.py`:** Add `isinstance(..., dict)` checks at lines 196 and 203.
5. **Add answer-level faithfulness evaluation:** Measure whether OKF **triples** (`triples_text`) improve LLM synthesis/citation accuracy even when chunk ranking is unchanged.

---

## 9. Limitations

- **Corpus size:** 6 full PDFs / 183 chunks; on a larger corpus (e.g. 500–10,000 chunks), OKF could surface chunks outside `candidate_k=24`, though only once cross-document edges and provenance chunk links exist.
- **No LLM answer-level grading:** This benchmark strictly measured **retrieval** (`P@5`, `R@5`, `HR@5`, `MRR`, `nDCG@5`) and latency; it did not evaluate whether injected `triples_text` improves generated answer reasoning or citation faithfulness.
- **SQLite vs. PostgreSQL FTS:** Executed on `sqlite_hybrid_rrf` (`_keyword_score`), not PostgreSQL `ts_rank_cd`. Re-run on Postgres/pgvector before citing production latency figures.

---

## 10. Reproduction Commands

```powershell
Set-Location "c:\Users\NAITIK\OneDrive\Desktop\KnowledgeBench\KnowledgeBench\backend"
python benchmarks\build_eval_queries.py     # regenerates & DB-verifies eval_queries_v1.json
python benchmarks\run_fair_benchmark.py     # runs cold-start + 3 warm trials + 8 ablations -> results_v1.json
python -m pytest -q                         # verifies unit & integration suite (43 passed)
```

**Artifacts:**
- [`backend/benchmarks/eval_queries_v1.json`](eval_queries_v1.json)
- [`backend/benchmarks/results_v1.json`](results_v1.json)
- [`backend/benchmarks/corpus_manifest.json`](corpus_manifest.json)
- [`backend/benchmarks/build_eval_queries.py`](build_eval_queries.py)
- [`backend/benchmarks/run_fair_benchmark.py`](run_fair_benchmark.py)
- [`backend/app/services/evaluation/benchmark.py`](../app/services/evaluation/benchmark.py)
