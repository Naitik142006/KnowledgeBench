# KnowledgeBench v2 Fair Retrieval Benchmark: Original RAG vs. Original OKF vs. Improved OKF

**Date:** 2026-12-28 · **Version:** `v2.0` · **Dataset:** Identical to `v1.0` (`eval_queries_v1.json`, 6 full PDFs, 183 chunks, `K=5`)  
**Bottom Line:** The three root-cause fixes **solved cross-document graph connectivity** (`0 → 2` high-precision cross-paper links, `0` false merges), **achieved 100% chunk-level provenance traceability** (`50/50` concepts, `52/52` relations), and **doubled cross-paper document recall** (`0.5000 → 1.0000`, `n=4`). **However, unconditional per-document diversity (`max_chunks_per_doc=3, penalty=0.08`) caused a statistically significant regression on overall chunk metrics** (`R@5: 0.6810 → 0.5423`, `-20.37%`, `p=0.0158`; `nDCG@5: 0.5904 → 0.5084`, `-13.89%`, `p=0.0164`), and **OKF enrichment itself still did not improve fixed-`K=5` retrieval ranking over Standard Hybrid RAG**.

![KnowledgeBench v2 Fair Benchmark Comparison](benchmark_comparison_v2.png)

---

## 1. Executive Comparison Table (Strict Fixed `K=5`, `n=28` Queries)

| Configuration | Chunk P@5 | Chunk R@5 | Chunk HR@5 | Chunk MRR | Chunk nDCG@5 | Doc P@5 | Doc R@5 | Doc nDCG@5 | CP Doc R@5 (`n=4`) | Mean ms | P95 ms | OKF ov. ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **`orig_baseline_rag`** *(v1 Standard Hybrid RAG)* | **0.3143** | **0.6810** | **0.9286** | **0.7143** | **0.5904** | **0.9583** | 0.9286 | 0.9447 | 0.5000 | 169.79 | 250.00 | 0.00 |
| **`orig_okf_rag`** *(v1 intra-doc, blind scan)* | **0.3143** | **0.6810** | **0.9286** | **0.7143** | **0.5904** | **0.9583** | 0.9286 | 0.9447 | 0.5000 | 207.36 | 298.03 | 10.33 |
| **`baseline_rag_diversity`** *(Fix 3 only, no OKF)* | 0.2571 | 0.5423 | 0.8214 | 0.6845 | 0.5084 | 0.5179 | **1.0000** | **0.9956** | **1.0000** | **159.56** | **222.44** | 0.00 |
| **`improved_okf_prov_only`** *(Fixes 1+2, no div)* | **0.3143** | **0.6810** | **0.9286** | **0.7143** | **0.5904** | **0.9583** | 0.9286 | 0.9447 | 0.5000 | 183.36 | 237.19 | 23.97 |
| **`improved_okf_full`** *(Fixes 1+2+3 combined)* | 0.2571 | 0.5423 | 0.8214 | 0.6845 | 0.5084 | 0.5179 | **1.0000** | **0.9956** | **1.0000** | 185.64 | 241.94 | 24.59 |

> **Critical Attribution Finding:** `improved_okf_full` and `baseline_rag_diversity` produced **identical** retrieval metrics (`Δ = 0.0000` on every metric), and `improved_okf_prov_only` was **identical** to `orig_baseline_rag` (`Δ = 0.0000`). **100% of the cross-paper gain AND 100% of the single-paper regression came from Fix 3 (per-document diversity reranking), NOT from OKF graph expansion.**

*(Note on latency: total warm retrieval time dropped from `207.36 ms` on `orig_okf_rag` to `183.36–185.64 ms` on OKF v2, P95 `298.03 → 237.19–241.94 ms`; however, the isolated in-loop `okf_overhead_mean_ms` measured `10.33 ms` for `orig_okf_rag` vs. `23.97–24.59 ms` for OKF v2 due to DB provenance lookups + cross-doc sorting and run-level timing jitter.)*

---

## 2. Paired Statistical Significance (`improved_okf_full` vs. `orig_baseline_rag`, `n=28`)

*(10,000 paired bootstrap resamples, 10,000 two-sided paired sign-flip permutations, seed `42`. Identical results vs. `orig_okf_rag`.)*

| Level | Metric | Baseline | Improved OKF (All 3) | Abs Diff | % Change | 95% Bootstrap CI | Permutation `p` | Significant (`p<0.05`)? | W / L / T |
|---|---|---:|---:|---:|---:|---|---:|:---:|:---:|
| Chunk | **Precision@5** | 0.3143 | 0.2571 | -0.0571 | -18.18% | `[-0.1143, 0.0000]` | 0.0894 | No | 3 / 9 / 16 |
| Chunk | **Recall@5** | 0.6810 | 0.5423 | **-0.1387** | **-20.37%** | `[-0.2500, -0.0351]` | **0.0158** | **Yes (regression)** | 3 / 9 / 16 |
| Chunk | **Hit Rate@5** | 0.9286 | 0.8214 | -0.1071 | -11.54% | `[-0.2143, 0.0000]` | 0.2413 | No | 0 / 3 / 25 |
| Chunk | **MRR** | 0.7143 | 0.6845 | -0.0298 | -4.17% | `[-0.0655, 0.0000]` | 0.2413 | No | 0 / 3 / 25 |
| Chunk | **nDCG@5** | 0.5904 | 0.5084 | **-0.0820** | **-13.89%** | `[-0.1453, -0.0193]` | **0.0164** | **Yes (regression)** | 3 / 11 / 14 |
| Doc | **Precision@5** | 0.9583 | 0.5179 | **-0.4405** | **-45.96%** | `[-0.5208, -0.3512]` | **0.0001** | **Yes (regression)** | 0 / 23 / 5 |
| Doc | **Recall@5** | 0.9286 | 1.0000 | +0.0714 | +7.69% | `[+0.0179, +0.1429]` | 0.1167 | No (`n=4` cross-paper) | 4 / 0 / 24 |
| Doc | **Hit Rate@5** | 1.0000 | 1.0000 | 0.0000 | 0.00% | `[0.0000, 0.0000]` | 1.0000 | No | 0 / 0 / 28 |
| Doc | **MRR** | 1.0000 | 1.0000 | 0.0000 | 0.00% | `[0.0000, 0.0000]` | 1.0000 | No | 0 / 0 / 28 |
| Doc | **nDCG@5** | 0.9447 | 0.9956 | +0.0509 | +5.39% | `[+0.0094, +0.1018]` | 0.1167 | No (`n=4` cross-paper) | 4 / 0 / 24 |

---

## 3. Per-Query Breakdown: Wins vs. Regressions

### 3.1 Cross-Paper Multi-Hop Queries (`mh_05`–`mh_08`, ALL 4 Improved Doc Coverage)

| Query | Base C-R@5 | Imp C-R@5 | Base C-nDCG@5 | Imp C-nDCG@5 | Δ C-nDCG@5 | Base D-R@5 | Imp D-R@5 | Docs in Top-5 | Cross-Doc OKF Rels |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **`mh_05`** | 0.25 | **0.50** | 0.11 | **0.19** | **+0.0859** | 0.50 | **1.00** | 1 → 2 | 0 |
| **`mh_06`** | 0.25 | **0.50** | 0.44 | **0.72** | **+0.2774** | 0.50 | **1.00** | 1 → 2 | **1** (`same_as` RAG) |
| **`mh_07`** | 0.40 | **0.60** | 0.55 | **0.65** | **+0.1016** | 0.50 | **1.00** | 1 → 2 | **1** (`relates_to` Agents) |
| **`mh_08`** | 0.00 | 0.00 | 0.00 | 0.00 | 0.0000 | 0.50 | **1.00** | 1 → 4 | 0 |

### 3.2 Biggest Single-Paper Regressions (Why Unconditional Diversity Hurt)

When a question is answered strictly by **one paper** (24/28 queries), capping/penalizing that paper forced lower-relevance chunks from other papers into slots 4–5:

| Query | Category | C-R@5 (Base → Imp) | C-nDCG@5 (Base → Imp) | Δ C-nDCG@5 |
|---|---|---:|---:|---:|
| `sem_03` | `semantic` | 1.00 → 0.00 | 0.46 → 0.00 | **-0.4624** |
| `rel_01` | `relationship` | 1.00 → 0.50 | 1.00 → 0.61 | **-0.3869** |
| `sem_04` | `semantic` | 0.67 → 0.00 | 0.36 → 0.00 | **-0.3580** |
| `sem_01` | `semantic` | 0.50 → 0.00 | 0.36 → 0.00 | **-0.3558** |
| `rel_10` | `relationship` | 1.00 → 0.50 | 0.65 → 0.39 | **-0.2640** |
| `rel_06` | `relationship` | 1.00 → 0.50 | 0.85 → 0.61 | **-0.2372** |
| `rel_08` | `relationship` | 1.00 → 0.67 | 0.91 → 0.67 | **-0.2346** |
| `mh_04` | `multi_hop` | 0.67 → 0.33 | 0.33 → 0.12 | **-0.2152** |

---

## 4. Diversity Sensitivity Grid (Single-Paper vs. Cross-Paper Trade-off)

| `max_per_doc` | `penalty` | Overall C-P@5 | Overall C-R@5 | Overall C-nDCG@5 | Single-Paper nDCG@5 | Cross-Paper nDCG@5 | Cross-Paper Doc R@5 | CP Avg Docs |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `0` *(off)* | `0.00` | **0.3143** | **0.6810** | **0.5904** | **0.6430** | 0.2751 | 0.5000 | 1.00 |
| `2` | `0.04` | 0.2429 | 0.5274 | 0.5006 | 0.5221 | 0.3716 | **1.0000** | 3.00 |
| `2` | `0.08` | 0.2357 | 0.5095 | 0.4896 | 0.5060 | **0.3913** | **1.0000** | 3.00 |
| `2` | `0.12` | 0.2286 | 0.5024 | 0.4871 | 0.5060 | 0.3740 | **1.0000** | 3.00 |
| `3` | `0.04` | 0.2714 | 0.5720 | 0.5313 | 0.5583 | 0.3699 | **1.0000** | 2.50 |
| `3` | `0.08` | 0.2571 | 0.5423 | 0.5084 | 0.5279 | **0.3913** | **1.0000** | 2.50 |
| `3` | `0.12` | 0.2214 | 0.4845 | 0.4811 | 0.4990 | 0.3740 | **1.0000** | 2.75 |
| **`4`** | **`0.04`** | **0.2857** | **0.5958** | **0.5431** | **0.5720** | 0.3699 | **1.0000** | 2.50 |
| `4` | `0.08` | 0.2500 | 0.5244 | 0.5020 | 0.5205 | **0.3913** | **1.0000** | 2.50 |
| `4` | `0.12` | 0.2214 | 0.4845 | 0.4821 | 0.5001 | 0.3740 | **1.0000** | 2.75 |

Every tested unconditional diversity setting doubled `cross_paper` Doc Recall@5 (`0.50 → 1.00`), **but none avoided hurting single-paper Chunk nDCG@5** (`0.6430 → 0.4990–0.5720`).

---

## 5. OKF Extraction, Provenance & Cross-Document Link Audit

| Statistic | v1 (`orig_okf_rag`) | v2 (`improved_okf_*`) |
|---|---:|---:|
| Documents / Chunks | 6 / 183 | 6 / 183 |
| Concepts extracted / total | 50 | 50 |
| Concepts grounded with verified `source_chunk_ids` | 0 (0%) | **50 / 50 (100%)** |
| Intra-document relations | 50 | 50 |
| Cross-document relations | 0 (0%) | **2** (`1 same_as`, `1 relates_to`, **0 false merges** out of 1,035 pairs) |
| Relations grounded with `source_document_id`, `target_document_id`, `evidence_chunk_ids` | 0 (0%) | **52 / 52 (100%)** |
| Relation validation status (`validated` / `weak` / `unvalidated`) | 50 / 0 / 0 | **52 / 0 / 0** |
| Queries enriched | 17 / 28 | 17 / 28 |
| Queries hitting a cross-document OKF relation | 0 / 28 | **3 / 28** |
| Expanded pool precision (`relevant / total`) | 3 / 51 (5.9%) | 3 / 50 (6.0%, `prov_only`) · 2 / 51 (3.9%, `full`) |
| Queries where OKF chunk displaced a top-5 slot | 0 / 28 | 0 / 28 (`prov_only`) · 1 / 28 (`full`, **+0 rel / +1 irrel**) |

### Verified Cross-Document Links Created (Manual Precision Audit: 2/2 Valid, 0 False Merges)
1. **`same_as` (`w=0.920`, `cos=0.881`, `6` evidence chunks):**  
   `2504.13684v1:retrieval-augmented-generation` ↔ `2401.15391v1:retrieval-augmented-generation`
2. **`relates_to` (`w=0.814`, `shared_terms=['agent', 'llm']`, `jaccard=0.50`, `6` evidence chunks):**  
   `2510.09567v1:code-powered-llm-agents` ↔ `2511.02841v2:llm-based-ai-agents`

---

## 6. Files Modified & Added

| File | Change |
|---|---|
| [`backend/app/db/models/okf.py`](../app/db/models/okf.py) | Added `source_chunk_ids` to `OKFConcept`; `source_document_id`, `target_document_id`, `evidence_chunk_ids` to `OKFRelation`. |
| [`backend/alembic/versions/008_okf_chunk_provenance.py`](../alembic/versions/008_okf_chunk_provenance.py) | Idempotent SQLite/PostgreSQL migration using `UniversalUUID` and `UniversalJSON`. |
| [`backend/app/schemas/okf.py`](../app/schemas/okf.py), [`validator.py`](../app/services/okf/validator.py) | Added `"same_as"` relation type. |
| [`backend/app/services/okf/extractor.py`](../app/services/okf/extractor.py) | Added `isinstance(..., dict)` guards at lines 208 & 216 (eliminating the `'str' object has no attribute 'get'` edge case). |
| [`backend/app/services/okf/provenance.py`](../app/services/okf/provenance.py) *(new)* | Grounded chunk-level provenance resolver (lexical + dense similarity; never fabricates IDs) + backfill helper. |
| [`backend/app/services/okf/linker.py`](../app/services/okf/linker.py) *(new)* | Conservative, idempotent cross-document concept linker preserving per-document records and provenance. |
| [`backend/app/services/okf/enrichment.py`](../app/services/okf/enrichment.py) | Strict chunk-level provenance retrieval (no blind full-doc cosine scan), cross-doc relation priority, `provenance_map`, and `use_chunk_provenance` flag. |
| [`backend/app/services/rag/search.py`](../app/services/rag/search.py) | Relevance-gated, configurable per-document diversity reranking (`max_chunks_per_doc`, `doc_diversity_penalty`, `diversity_min_score_ratio`) with backfill & `SimpleNamespace` safety. |
| [`backend/app/services/ingestion/pipeline.py`](../app/services/ingestion/pipeline.py) | Computes chunk-level provenance during ingestion and runs `link_cross_document_concepts()` across the owner's documents. |
| [`backend/app/core/config.py`](../app/core/config.py) | Added configurable OKF provenance, cross-doc linking, and retrieval diversity settings. |
| [`backend/app/api/knowledge.py`](../app/api/knowledge.py), [`backend/app/services/research/service.py`](../app/services/research/service.py) | Exposes `source_chunk_ids`, `source_document_id`, `target_document_id`, `evidence_chunk_ids`, `is_cross_document`, `chunk_id`, and `okf_provenance`. |
| [`backend/app/services/evaluation/benchmark.py`](../app/services/evaluation/benchmark.py) | Fair fixed-`K` merge with pass-through provenance & diversity arguments. |
| [`backend/tests/unit/test_okf_improvements.py`](../tests/unit/test_okf_improvements.py) *(new)* | 5 unit/integration tests covering all three fixes. |
| [`backend/tests/integration/test_okf_enrichment_flow.py`](../tests/integration/test_okf_enrichment_flow.py) | Updated seeded test concepts/relations to include valid chunk provenance IDs. |

**Verification:** `python -m pytest -q` → **48 passed in 8.62s** (zero failures, zero warnings).

---

## 7. Honest Recommendation: Is Improved OKF Genuinely Better?

**Partially yes — on architecture, traceability, and cross-document knowledge graphs — but NOT yet on fixed-`K=5` retrieval precision/recall:**

1. **KEEP Fixes 1 & 2 (`linker.py` + `provenance.py` + strict provenance `enrichment.py`) in production:**
   - Zero retrieval regression (`improved_okf_prov_only` ties `orig_baseline_rag` exactly on every metric).
   - **100% chunk-level traceability** (`50/50` concepts, `52/52` relations) with untraceable chunks strictly blocked.
   - **Clean, zero-false-merge cross-document links** (`2/2` accurate links spanning RAG and AI Agents papers).
2. **DO NOT keep Fix 3 (`max_chunks_per_doc=3, penalty=0.08`) unconditionally enabled for every query:**
   - Unconditional diversity significantly **regressed** overall Chunk Recall@5 (`-20.37%`, `p=0.0158`), Chunk nDCG@5 (`-13.89%`, `p=0.0164`), and Doc Precision@5 (`-45.96%`, `p=0.0001`).
   - **Next step before shipping:** Either set default `RETRIEVAL_MAX_CHUNKS_PER_DOC=0` and `RETRIEVAL_DOC_DIVERSITY_PENALTY=0.0` OR **query-intent-gate diversity** (enable `max_chunks_per_doc=3, penalty=0.04–0.08` *only* when the query contains comparative/multi-document signals or matches concepts across `>=2` documents via Fix 1!).
3. **Why OKF still ties Baseline Hybrid RAG on chunk ranking:**
   - In a 183-chunk corpus, Hybrid RRF (`candidate_k=24`) already considers the linked provenance chunks. To make OKF genuinely *lift* retrieval accuracy, add **answer-level synthesis evaluation** (testing whether `triples_text` improves LLM faithfulness/multi-hop completeness), **larger-corpus testing** (1,000+ chunks), and **query-gated multi-document retrieval**!

---

## 8. Artifacts Generated
- [`backend/benchmarks/BENCHMARK_REPORT_V2.md`](BENCHMARK_REPORT_V2.md)
- [`backend/benchmarks/results_v2.json`](results_v2.json)
- [`backend/benchmarks/metrics_comparison_v2.csv`](metrics_comparison_v2.csv)
- [`backend/benchmarks/per_query_results_v2.csv`](per_query_results_v2.csv)
- [`backend/benchmarks/benchmark_comparison_v2.png`](benchmark_comparison_v2.png)
- [`backend/benchmarks/upgrade_corpus_v2.py`](upgrade_corpus_v2.py) · [`backend/benchmarks/run_benchmark_v2.py`](run_benchmark_v2.py)
