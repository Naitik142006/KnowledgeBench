# KnowledgeBench V3 Fair Retrieval Benchmark: Query-Intent-Gated Document Diversity

**Date:** 2026-12-28 · **Version:** `v3.0` · **Dataset:** Identical to `v1.0`/`v2.0` (`eval_queries_v1.json`, 6 full PDFs, 183 chunks, `K=5`, `BAAI/bge-small-en-v1.5`)  
**Zero Leakage & Zero Tuning:** `evaluate_diversity_gate()` was written from general linguistic/OKF principles **before** running V3, received **no ground-truth labels**, and was evaluated in a single blind run without threshold tuning against `eval_queries_v1.json`.

![KnowledgeBench V3 Benchmark Comparison](benchmark_comparison_v3.png)

---

## 1. Executive Summary & 4-Point Final Decision

| Decision Criterion | Verdict | Evidence |
|---|---|---|
| **1. Preserves single-document retrieval quality?** | **Mostly Yes** *(1 FP out of 24)* | Single-doc Chunk nDCG@5: **`0.6430 → 0.6331` (`-1.54%`)**, HR@5 **`0.9583 → 0.9583`**, MRR **`0.7292 → 0.7292`**, vs. V2 unconditional **`0.5279` (`-17.9%`)**. Only 1 false activation (`rel_06`). |
| **2. Retains cross-document retrieval benefits?** | **Mostly Yes** | Cross-paper Doc R@5: **`0.5000 → 0.8750` (`+75.0%`)**, Chunk P@5 **`0.2000 → 0.3500`**, Chunk R@5 **`0.2250 → 0.4000`**, Chunk nDCG@5 **`0.2751 → 0.3913` (`+42.2%`)**. *(See `mh_08` pool-size note below.)* |
| **3. Improves overall retrieval quality?** | **Directionally Yes, NOT Statistically Significant vs. Baseline (`n=28`); Significantly Better than V2 Unconditional** | vs. Original Hybrid RAG: P@5 **`0.3143 → 0.3286` (`+4.55%`, `p=0.6296`)**, R@5 **`0.6810 → 0.6881` (`+1.05%`, `p=1.0`)**, nDCG@5 **`0.5904 → 0.5986` (`+1.38%`, `p=0.6186`)**, Doc R@5 **`0.9286 → 0.9821` (`+5.77%`, `p=0.2493`)**.<br>vs. V2 Unconditional: **P@5 `+27.78%` (`p=0.0068`), R@5 `+26.89%` (`p=0.0068`), nDCG@5 `+17.74%` (`p=0.0022`), Doc P@5 `+85.06%` (`p=0.0001`)**. |
| **4. Acceptable latency overhead?** | **Yes** | Gate overhead: **`0.0351 ms` mean** (35 µs, zero LLM calls). Total warm latency: **`142.63 ms` (P95 `182.24 ms`)** vs. V2 no-div **`140.17 ms` (P95 `183.26 ms`)** and Original RAG **`149.56 ms` (P95 `209.82 ms`)**. |

**Objective Final Recommendation:** **Keep V3 (`retrieval_diversity_mode="auto"`) as the default over V2 unconditional diversity (`"always"`),** while noting transparently that against **Original Standard Hybrid RAG** the overall `K=5` chunk delta (`+0.0081` nDCG@5, `p=0.6186`) is **not statistically significant at `n=28`**. V3 eliminates the statistically significant V2 regression (`p=0.0022` recovery), captures **3/4** cross-paper document-recall wins (`0.50 → 1.00` on `mh_05`, `mh_06`, `mh_07`), preserves **100% chunk-level provenance traceability**, and adds negligible latency (`0.035 ms`). For deployments dominated by single-paper factual lookup where *zero* false activations are acceptable, `RETRIEVAL_DIVERSITY_MODE=off` remains cleanly configurable.

---

## 2. Full Comparison Across All 5 Pipelines & 4 Query Slices (`K=5`)

### 2.1 All Queries Combined (`n=28`)

| Pipeline | Act. | Chunk P@5 | Chunk R@5 | Chunk HR@5 | Chunk MRR | Chunk nDCG@5 | Doc P@5 | Doc R@5 | Doc nDCG@5 | Mean ms | P95 ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `orig_baseline_rag` | 0/28 | 0.3143 | 0.6810 | **0.9286** | **0.7143** | 0.5904 | **0.9583** | 0.9286 | 0.9447 | 149.56 | 209.82 |
| `orig_okf_rag` | 0/28 | 0.3143 | 0.6810 | **0.9286** | **0.7143** | 0.5904 | **0.9583** | 0.9286 | 0.9447 | 143.07 | 189.81 |
| `v2_okf_no_diversity` | 0/28 | 0.3143 | 0.6810 | **0.9286** | **0.7143** | 0.5904 | **0.9583** | 0.9286 | 0.9447 | **140.17** | 183.26 |
| `v2_okf_unconditional_div` | 28/28 | 0.2571 | 0.5423 | 0.8214 | 0.6845 | 0.5084 | 0.5179 | **1.0000** | **0.9956** | 141.55 | 186.52 |
| **`v3_okf_intent_gated`** | **5/28** | **0.3286** | **0.6881** | **0.9286** | **0.7143** | **0.5986** | **0.9583** | 0.9821 | 0.9862 | 142.63 | **182.24** |

### 2.2 Single-Document Queries (`n=24`)

| Pipeline | Act. | Chunk P@5 | Chunk R@5 | Chunk HR@5 | Chunk MRR | Chunk nDCG@5 | Doc P@5 | Doc R@5 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `orig_baseline_rag` / `orig_okf` / `v2_no_div` | 0/24 | **0.3333** | **0.7569** | **0.9583** | **0.7292** | **0.6430** | **0.9514** | 1.0000 |
| `v2_okf_unconditional_div` | 24/24 | 0.2417 | 0.5660 | 0.8333 | 0.6944 | 0.5279 | 0.4583 | 1.0000 |
| **`v3_okf_intent_gated`** | **1/24** | 0.3250 | 0.7361 | **0.9583** | **0.7292** | 0.6331 | **0.9514** | 1.0000 |

### 2.3 Cross-Document Queries (`n=4`: `mh_05`–`mh_08`)

| Pipeline | Act. | Chunk P@5 | Chunk R@5 | Chunk HR@5 | Chunk MRR | Chunk nDCG@5 | Doc P@5 | Doc R@5 | Doc nDCG@5 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `orig_baseline_rag` / `orig_okf` / `v2_no_div` | 0/4 | 0.2000 | 0.2250 | 0.7500 | 0.6250 | 0.2751 | 1.0000 | 0.5000 | 0.6131 |
| `v2_okf_unconditional_div` | 4/4 | **0.3500** | **0.4000** | **0.7500** | **0.6250** | **0.3913** | 0.8750 | **1.0000** | **0.9693** |
| **`v3_okf_intent_gated`** | **4/4** | **0.3500** | **0.4000** | **0.7500** | **0.6250** | **0.3913** | **1.0000** | 0.8750 | 0.9033 |

### 2.4 Multi-Hop Queries (`n=8`: 4 intra-paper + 4 cross-paper)

| Pipeline | Act. | Chunk P@5 | Chunk R@5 | Chunk HR@5 | Chunk MRR | Chunk nDCG@5 | Doc P@5 | Doc R@5 | Doc nDCG@5 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `orig_baseline_rag` / `orig_okf` / `v2_no_div` | 0/8 | 0.3250 | 0.4458 | 0.8750 | 0.7500 | 0.4371 | 1.0000 | 0.7500 | 0.8065 |
| `v2_okf_unconditional_div` | 8/8 | 0.3500 | 0.4604 | 0.8750 | 0.7500 | 0.4433 | 0.6458 | **1.0000** | **0.9847** |
| **`v3_okf_intent_gated`** | **4/8** | **0.4000** | **0.5333** | **0.8750** | **0.7500** | **0.4953** | **1.0000** | 0.9375 | 0.9516 |

---

## 3. Paired Statistical Significance (`n=28`, 10,000 Bootstrap / Permutation Trials, seed `42`)

### 3.1 V3 Intent-Gated vs. Original Standard Hybrid RAG

| Level | Metric | Baseline | V3 | Abs Diff | % Change | 95% CI | `p` | Significant? | W/L/T |
|---|---|---:|---:|---:|---:|---|---:|:---:|:---:|
| Chunk | P@5 | 0.3143 | 0.3286 | +0.0143 | +4.55% | `[-0.0143, +0.0429]` | 0.6296 | No | 3/1/24 |
| Chunk | R@5 | 0.6810 | 0.6881 | +0.0071 | +1.05% | `[-0.0446, +0.0500]` | 1.0000 | No | 3/1/24 |
| Chunk | HR@5 | 0.9286 | 0.9286 | 0.0000 | 0.00% | `[0.0000, 0.0000]` | 1.0000 | No | 0/0/28 |
| Chunk | MRR | 0.7143 | 0.7143 | 0.0000 | 0.00% | `[0.0000, 0.0000]` | 1.0000 | No | 0/0/28 |
| Chunk | nDCG@5 | 0.5904 | 0.5986 | +0.0081 | +1.38% | `[-0.0187, +0.0363]` | 0.6186 | No | 3/1/24 |
| Doc | P@5 | 0.9583 | 0.9583 | 0.0000 | 0.00% | `[0.0000, 0.0000]` | 1.0000 | No | 0/0/28 |
| Doc | R@5 | 0.9286 | 0.9821 | +0.0536 | +5.77% | `[0.0000, +0.1250]` | 0.2493 | No | 3/0/25 |
| Doc | nDCG@5 | 0.9447 | 0.9862 | +0.0415 | +4.39% | `[0.0000, +0.0967]` | 0.2493 | No | 3/0/25 |

### 3.2 V3 Intent-Gated vs. V2 Unconditional Diversity

| Level | Metric | V2 Uncond. | V3 | Abs Diff | % Change | 95% CI | `p` | Significant? | W/L/T |
|---|---|---:|---:|---:|---:|---|---:|:---:|:---:|
| Chunk | **P@5** | 0.2571 | **0.3286** | **+0.0714** | **+27.78%** | `[+0.0286, +0.1214]` | **0.0068** | **Yes** | 8/0/20 |
| Chunk | **R@5** | 0.5423 | **0.6881** | **+0.1458** | **+26.89%** | `[+0.0565, +0.2500]` | **0.0068** | **Yes** | 8/0/20 |
| Chunk | **nDCG@5** | 0.5084 | **0.5986** | **+0.0902** | **+17.74%** | `[+0.0383, +0.1467]` | **0.0022** | **Yes** | 10/0/18 |
| Doc | **P@5** | 0.5179 | **0.9583** | **+0.4405** | **+85.06%** | `[+0.3512, +0.5208]` | **0.0001** | **Yes** | 23/0/5 |
| Doc | R@5 | 1.0000 | 0.9821 | -0.0179 | -1.79% | `[-0.0536, 0.0000]` | 1.0000 | No | 0/1/27 |

---

## 4. Intent-Gate Audit (Zero Ground-Truth Leakage)

- **Total activations:** `5 / 28` (`17.9%`)
- **True positives (4/4):** `mh_05`, `mh_06`, `mh_07`, `mh_08` (**Gate Recall = `1.0000`**)
- **False negatives (0/4):** None (**0 missed cross-paper queries**)
- **False positives (1/24):** `rel_06` (**Gate Precision = `0.8000`**, `23/24` true negatives)

| Query | Scope | Triggered Reasons | C-R@5 (Base → V3) | C-nDCG (Base → V3) | D-R@5 (Base → V3) |
|---|---|---|---|---|---|
| `mh_05` | `cross_paper` | `explicit_multi_paper_phrasing`, `comparative_query_spanning_multiple_okf_docs` | 0.25 → **0.50** | 0.11 → **0.19** | 0.50 → **1.00** |
| `mh_06` | `cross_paper` | `cross_doc_okf_with_synthesis_cue` | 0.25 → **0.50** | 0.44 → **0.72** | 0.50 → **1.00** |
| `mh_07` | `cross_paper` | `explicit_multi_paper_phrasing`, `cross_doc_okf_with_synthesis_cue` | 0.40 → **0.60** | 0.55 → **0.65** | 0.50 → **1.00** |
| `mh_08` | `cross_paper` | `explicit_multi_paper_phrasing` | 0.00 → 0.00 | 0.00 → 0.00 | 0.50 → 0.50* |
| **`rel_06`** *(FP)* | `single_paper` | `cross_doc_okf_with_synthesis_cue` | 1.00 → **0.50** | 0.85 → **0.61** | 1.00 → 1.00 |

*\*Honest diagnostic on `mh_08`:* V3 **did** activate diversity on `mh_08`, but ran diversity over `raw_pool` (`top_k=18`) instead of `candidate_k=24`; the second paper (`2511.02841v2`) had already been trimmed from the 18-chunk pool, whereas `v2_okf_unconditional_div` applied diversity directly during the `candidate_k=24` pass. Re-running diversity directly over `candidate_k=24` (without trimming to 18 first) is a clean follow-up engineering fix — intentionally **not** patched mid-experiment so V3 results stay strictly blind.

---

## 5. Provenance & Traceability Verification

| Check | Result |
|---|---|
| Concepts with verified `source_chunk_ids` | **50 / 50 (100.0%)** |
| Relations with verified `evidence_chunk_ids` + doc IDs | **52 / 52 (100.0%)** (50 intra-doc + 2 cross-doc) |
| Untraceable OKF chunks injected | **0** |
| Ground-truth labels passed to intent gate | **False** |
| Backend automated tests (`pytest -q`) | **53 / 53 passed in 8.41s** |

---

## 6. Files Added & Modified in V3

| File | Purpose |
|---|---|
| [`backend/app/services/rag/intent_gate.py`](../app/services/rag/intent_gate.py) *(new)* | Deterministic, explainable, zero-LLM query-intent gate (`off` / `always` / `auto`). |
| [`backend/app/core/config.py`](../app/core/config.py) | Added `retrieval_diversity_mode: str = "auto"`. |
| [`backend/app/services/rag/search.py`](../app/services/rag/search.py) | Only applies default diversity when mode is `"always"`; `"auto"` routes through `intent_gate.py`. |
| [`backend/app/services/research/service.py`](../app/services/research/service.py) | Calls `evaluate_diversity_gate()` post-OKF enrichment and logs `diversity_enabled` / `diversity_reasons` in diagnostics and message metadata. |
| [`backend/app/services/evaluation/benchmark.py`](../app/services/evaluation/benchmark.py) | Imported `evaluate_diversity_gate` for benchmark integration. |
| [`backend/tests/unit/test_intent_gate.py`](../tests/unit/test_intent_gate.py) *(new)* | 5 unit tests covering single-doc suppression, comparative/multi-paper activation, cross-doc OKF gating, metadata override, and explicit modes. |
| [`backend/benchmarks/run_benchmark_v3.py`](run_benchmark_v3.py) *(new)* | Reproducible 5-pipeline V3 benchmark + chart/CSV exporter. |

**Generated Artifacts:**
- [`backend/benchmarks/BENCHMARK_REPORT_V3.md`](BENCHMARK_REPORT_V3.md)
- [`backend/benchmarks/results_v3.json`](results_v3.json)
- [`backend/benchmarks/metrics_comparison_v3.csv`](metrics_comparison_v3.csv)
- [`backend/benchmarks/per_query_results_v3.csv`](per_query_results_v3.csv)
- [`backend/benchmarks/benchmark_comparison_v3.png`](benchmark_comparison_v3.png)
