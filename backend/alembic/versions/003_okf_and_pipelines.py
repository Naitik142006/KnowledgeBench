"""okf_and_pipelines

Revision ID: 003_okf_pipelines
Revises: 002_research
Create Date: 2026-10-18 17:15:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql
from pgvector.sqlalchemy import Vector

# revision identifiers, used by Alembic.
revision: str = '003_okf_pipelines'
down_revision: Union[str, None] = '002_research'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # 1. OKF Bundles
    op.create_table(
        'okf_bundles',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column('research_request_id', postgresql.UUID(as_uuid=True), sa.ForeignKey('research_requests.id', ondelete='CASCADE'), nullable=False),
        sa.Column('name', sa.String(length=255), nullable=False),
        sa.Column('summary', sa.Text(), nullable=True),
        sa.Column('git_commit_sha', sa.String(length=64), nullable=True),
        sa.Column('created_at', sa.DateTime(), server_default=sa.func.now(), nullable=False),
    )
    op.create_index(op.f('ix_okf_bundles_research_request_id'), 'okf_bundles', ['research_request_id'])

    # 2. OKF Concepts
    op.create_table(
        'okf_concepts',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column('bundle_id', postgresql.UUID(as_uuid=True), sa.ForeignKey('okf_bundles.id', ondelete='CASCADE'), nullable=False),
        sa.Column('identifier', sa.String(length=255), nullable=False),
        sa.Column('title', sa.String(length=255), nullable=False),
        sa.Column('concept_type', sa.String(length=64), server_default='entity', nullable=False),
        sa.Column('description', sa.Text(), nullable=False),
        sa.Column('markdown_content', sa.Text(), nullable=False),
        sa.Column('confidence_score', sa.Float(), server_default='0.85', nullable=False),
        sa.Column('provenance_sources', postgresql.JSONB(), server_default='[]', nullable=False),
        sa.Column('embedding', Vector(384), nullable=True),
        sa.Column('created_at', sa.DateTime(), server_default=sa.func.now(), nullable=False),
    )
    op.create_index(op.f('ix_okf_concepts_bundle_id'), 'okf_concepts', ['bundle_id'])
    op.create_index(op.f('ix_okf_concepts_identifier'), 'okf_concepts', ['identifier'])

    # 3. OKF Relations
    op.create_table(
        'okf_relations',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column('bundle_id', postgresql.UUID(as_uuid=True), sa.ForeignKey('okf_bundles.id', ondelete='CASCADE'), nullable=False),
        sa.Column('source_identifier', sa.String(length=255), nullable=False),
        sa.Column('target_identifier', sa.String(length=255), nullable=False),
        sa.Column('relation_type', sa.String(length=64), server_default='relates_to', nullable=False),
        sa.Column('weight', sa.Float(), server_default='1.0', nullable=False),
        sa.Column('description', sa.Text(), nullable=True),
        sa.Column('created_at', sa.DateTime(), server_default=sa.func.now(), nullable=False),
    )
    op.create_index(op.f('ix_okf_relations_bundle_id'), 'okf_relations', ['bundle_id'])
    op.create_index(op.f('ix_okf_relations_source_identifier'), 'okf_relations', ['source_identifier'])
    op.create_index(op.f('ix_okf_relations_target_identifier'), 'okf_relations', ['target_identifier'])

    # 4. Pipeline Runs
    op.create_table(
        'pipeline_runs',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column('research_request_id', postgresql.UUID(as_uuid=True), sa.ForeignKey('research_requests.id', ondelete='CASCADE'), nullable=False),
        sa.Column('pipeline_type', sa.String(length=32), nullable=False),
        sa.Column('pipeline_name', sa.String(length=64), nullable=False),
        sa.Column('answer', sa.Text(), nullable=False),
        sa.Column('score', sa.Integer(), server_default='70', nullable=False),
        sa.Column('latency_ms', sa.Float(), server_default='0.0', nullable=False),
        sa.Column('token_usage', postgresql.JSONB(), server_default='{}', nullable=False),
        sa.Column('citations', postgresql.JSONB(), server_default='[]', nullable=False),
        sa.Column('strengths', postgresql.JSONB(), server_default='[]', nullable=False),
        sa.Column('weaknesses', postgresql.JSONB(), server_default='[]', nullable=False),
        sa.Column('winner', sa.Boolean(), server_default='false', nullable=False),
        sa.Column('metadata_info', postgresql.JSONB(), server_default='{}', nullable=False),
        sa.Column('created_at', sa.DateTime(), server_default=sa.func.now(), nullable=False),
    )
    op.create_index(op.f('ix_pipeline_runs_research_request_id'), 'pipeline_runs', ['research_request_id'])
    op.create_index(op.f('ix_pipeline_runs_pipeline_type'), 'pipeline_runs', ['pipeline_type'])


def downgrade() -> None:
    op.drop_table('pipeline_runs')
    op.drop_table('okf_relations')
    op.drop_table('okf_concepts')
    op.drop_table('okf_bundles')
