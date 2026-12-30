"""okf_chunk_provenance

Revision ID: 008_okf_provenance
Revises: 007_session_summary
Create Date: 2026-12-28 12:45:00.000000

Adds chunk-level provenance columns to okf_concepts and okf_relations
plus source/target document IDs on okf_relations for traceable cross-document linking.
"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa
from app.db.compat import UniversalUUID, UniversalJSON

revision: str = "008_okf_provenance"
down_revision: Union[str, None] = "007_session_summary"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    concept_cols = {c["name"] for c in inspector.get_columns("okf_concepts")}
    if "source_chunk_ids" not in concept_cols:
        op.add_column(
            "okf_concepts",
            sa.Column("source_chunk_ids", UniversalJSON(), server_default="[]", nullable=False),
        )

    rel_cols = {c["name"] for c in inspector.get_columns("okf_relations")}
    if "source_document_id" not in rel_cols:
        op.add_column("okf_relations", sa.Column("source_document_id", UniversalUUID(), nullable=True))
    if "target_document_id" not in rel_cols:
        op.add_column("okf_relations", sa.Column("target_document_id", UniversalUUID(), nullable=True))
    if "evidence_chunk_ids" not in rel_cols:
        op.add_column(
            "okf_relations",
            sa.Column("evidence_chunk_ids", UniversalJSON(), server_default="[]", nullable=False),
        )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    rel_cols = {c["name"] for c in inspector.get_columns("okf_relations")}
    for col in ("evidence_chunk_ids", "target_document_id", "source_document_id"):
        if col in rel_cols:
            op.drop_column("okf_relations", col)

    concept_cols = {c["name"] for c in inspector.get_columns("okf_concepts")}
    if "source_chunk_ids" in concept_cols:
        op.drop_column("okf_concepts", "source_chunk_ids")
