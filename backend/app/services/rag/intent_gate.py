"""Deterministic, explainable query-intent gate for per-document diversity reranking.

Activates multi-document diversity ONLY when a query exhibits genuine cross-document
intent — using general linguistic patterns, optional query metadata, and OKF cross-document
concept/relation signals. Never calls an LLM and never uses ground-truth labels.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional, Sequence

from app.core.config import settings

# General, domain-independent English patterns indicating multi-document / comparative intent.
_COMPARATIVE_RE = re.compile(
    r"\b("
    r"compare|comparing|comparison|versus|vs\.?|contrast|contrasting|"
    r"differences?\s+between|similarit(?:y|ies)\s+between|trade[- ]?offs?\s+between"
    r")\b",
    re.IGNORECASE,
)

_MULTI_PAPER_RE = re.compile(
    r"\b("
    r"across\s+(?:the\s+)?(?:two|three|four|multiple|several|both|all|different\s+)?(?:papers?|documents?|studies|works|sources|articles)|"
    r"both\s+(?:the\s+)?(?:[a-z0-9-]+\s+){0,3}(?:papers?|documents?|studies|works|experiments|benchmarks|approaches|systems)|"
    r"(?:two|three|multiple|several)\s+(?:[a-z0-9-]+\s+){0,2}(?:papers?|documents?|studies|works|sources)|"
    r"compare\s+how\s+(?:the\s+)?(?:two|three|both|multiple)"
    r")\b",
    re.IGNORECASE,
)

# General relational / connective cues used ONLY to corroborate a cross-document OKF match.
_SYNTHESIS_CUE_RE = re.compile(
    r"\b(and|address|addresses|complement|complements|combine|combines|integrate|integrates|bridge|relate|relates|together|versus|vs\.?)\b",
    re.IGNORECASE,
)


@dataclass
class DiversityGateDecision:
    enable_diversity: bool
    max_chunks_per_doc: int
    doc_diversity_penalty: float
    diversity_min_score_ratio: float
    reasons: List[str] = field(default_factory=list)
    signals: Dict[str, Any] = field(default_factory=dict)


def evaluate_diversity_gate(
    question: str,
    okf_activated_concepts: Sequence[Dict[str, Any]] = (),
    okf_cross_doc_relations: int = 0,
    query_metadata: Optional[Dict[str, Any]] = None,
    mode: Optional[str] = None,
    active_max_chunks_per_doc: Optional[int] = None,
    active_doc_diversity_penalty: Optional[float] = None,
    active_min_score_ratio: Optional[float] = None,
) -> DiversityGateDecision:
    """Determines whether per-document diversity reranking should activate for `question`.

    Modes:
    - 'off'    : never apply diversity (pure relevance ranking)
    - 'always' : always apply diversity (V2 unconditional behavior)
    - 'auto'   : deterministic intent gating (V3 default)
    """
    eff_mode = (mode or settings.retrieval_diversity_mode or "auto").strip().lower()
    eff_mpd = (
        settings.retrieval_max_chunks_per_doc
        if active_max_chunks_per_doc is None
        else active_max_chunks_per_doc
    )
    eff_pen = (
        settings.retrieval_doc_diversity_penalty
        if active_doc_diversity_penalty is None
        else active_doc_diversity_penalty
    )
    eff_ratio = (
        settings.retrieval_diversity_min_score_ratio
        if active_min_score_ratio is None
        else active_min_score_ratio
    )

    if eff_mode == "off":
        return DiversityGateDecision(
            enable_diversity=False,
            max_chunks_per_doc=0,
            doc_diversity_penalty=0.0,
            diversity_min_score_ratio=eff_ratio,
            reasons=["mode_off"],
            signals={"mode": eff_mode},
        )

    if eff_mode == "always":
        return DiversityGateDecision(
            enable_diversity=True,
            max_chunks_per_doc=eff_mpd,
            doc_diversity_penalty=eff_pen,
            diversity_min_score_ratio=eff_ratio,
            reasons=["mode_always"],
            signals={"mode": eff_mode},
        )

    q = (question or "").strip()
    meta = query_metadata or {}

    has_multi_paper = bool(_MULTI_PAPER_RE.search(q))
    has_comparative = bool(_COMPARATIVE_RE.search(q))
    has_synthesis_cue = bool(_SYNTHESIS_CUE_RE.search(q))
    meta_multi_doc = bool(meta.get("multi_document") or meta.get("scope") == "cross_paper")

    # Distinct documents represented among strongly matched OKF concepts
    matched_doc_ids = {
        str(c.get("document_id"))
        for c in (okf_activated_concepts or ())
        if c.get("document_id") and float(c.get("match_score") or 0.0) >= 0.72
    }
    strong_doc_ids = {
        str(c.get("document_id"))
        for c in (okf_activated_concepts or ())
        if c.get("document_id") and float(c.get("match_score") or 0.0) >= 0.80
    }
    has_cross_doc_okf = (okf_cross_doc_relations > 0) or (len(strong_doc_ids) >= 2)

    reasons: List[str] = []
    if meta_multi_doc:
        reasons.append("query_metadata_multi_document")
    if has_multi_paper:
        reasons.append("explicit_multi_paper_phrasing")
    if has_cross_doc_okf and (has_comparative or has_synthesis_cue or has_multi_paper):
        reasons.append("cross_doc_okf_with_synthesis_cue")
    elif has_comparative and len(matched_doc_ids) >= 2:
        reasons.append("comparative_query_spanning_multiple_okf_docs")
    elif has_comparative and re.search(r"\bboth\b|\btwo\b|\bmultiple\b|\bacross\b", q, re.IGNORECASE):
        reasons.append("comparative_multi_source_phrasing")

    enable = len(reasons) > 0
    return DiversityGateDecision(
        enable_diversity=enable,
        max_chunks_per_doc=eff_mpd if enable else 0,
        doc_diversity_penalty=eff_pen if enable else 0.0,
        diversity_min_score_ratio=eff_ratio,
        reasons=reasons if enable else ["single_document_default"],
        signals={
            "mode": eff_mode,
            "meta_multi_doc": meta_multi_doc,
            "has_multi_paper_phrasing": has_multi_paper,
            "has_comparative_phrasing": has_comparative,
            "has_synthesis_cue": has_synthesis_cue,
            "okf_cross_doc_relations": int(okf_cross_doc_relations or 0),
            "okf_matched_doc_count": len(matched_doc_ids),
            "okf_strong_doc_count": len(strong_doc_ids),
            "has_cross_doc_okf": has_cross_doc_okf,
        },
    )
