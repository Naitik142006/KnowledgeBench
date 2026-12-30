from pydantic import BaseModel, Field
from typing import Optional, Literal
from datetime import datetime, timezone
import uuid

RelationType = Literal["relates_to", "depends_on", "contradicts", "subconcept_of", "applies_to", "same_as"]

class OKFRelationSchema(BaseModel):
    source_identifier: str
    target_identifier: str
    relation_type: RelationType = "relates_to"
    description: Optional[str] = None
    weight: float = 1.0

class OKFConceptSchema(BaseModel):
    identifier: str = Field(..., description="Unique kebab-case identifier, e.g. quantum-supremacy")
    title: str
    concept_type: str = Field(default="entity", description="e.g. entity, theory, architecture, mechanism, limitation")
    description: str
    key_facts: list[str] = Field(default_factory=list)
    limitations: list[str] = Field(default_factory=list)
    provenance_source_ids: list[str] = Field(default_factory=list, description="IDs of sources supporting this concept")
    confidence_score: Optional[float] = Field(default=None, ge=0.0, le=1.0)
    relations: list[OKFRelationSchema] = Field(default_factory=list)

class OKFBundleExtractionResult(BaseModel):
    bundle_name: str
    summary: str
    concepts: list[OKFConceptSchema]
    extracted_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

class ConceptGraphNode(BaseModel):
    id: str
    label: str
    type: str
    description: str
    confidence: float
    citations_count: int = 1
    tags: list[str] = Field(default_factory=list)

class ConceptGraphEdge(BaseModel):
    source: str
    target: str
    label: str
    relation_type: str
    weight: float = 1.0

class ConceptGraphResponse(BaseModel):
    nodes: list[ConceptGraphNode]
    edges: list[ConceptGraphEdge]
    total_concepts: int
    bundle_id: Optional[uuid.UUID] = None
    git_commit_sha: Optional[str] = None
