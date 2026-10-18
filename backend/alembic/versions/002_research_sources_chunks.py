"""research_sources_chunks

Revision ID: 002_research
Revises: 001_initial
Create Date: 2026-10-18 12:00:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql
from pgvector.sqlalchemy import Vector

# revision identifiers, used by Alembic.
revision: str = '002_research'
down_revision: Union[str, None] = '001_initial'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Ensure vector extension exists
    op.execute("CREATE EXTENSION IF NOT EXISTS vector;")

    # 1. Research Requests
    op.create_table(
        'research_requests',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column('workspace_id', postgresql.UUID(as_uuid=True), sa.ForeignKey('workspaces.id', ondelete='CASCADE'), nullable=False),
        sa.Column('question', sa.Text(), nullable=False),
        sa.Column('status', sa.String(length=50), nullable=False, server_default='pending'),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index(op.f('ix_research_requests_status'), 'research_requests', ['status'])

    # 2. Sources
    op.create_table(
        'sources',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column('research_request_id', postgresql.UUID(as_uuid=True), sa.ForeignKey('research_requests.id', ondelete='CASCADE'), nullable=False),
        sa.Column('connector', sa.String(length=50), nullable=False),
        sa.Column('source_id', sa.String(length=512), nullable=False),
        sa.Column('title', sa.String(length=1024), nullable=False),
        sa.Column('url', sa.Text(), nullable=False),
        sa.Column('snippet', sa.Text(), server_default=''),
        sa.Column('content_hash', sa.String(length=64), nullable=False),
        sa.Column('published_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('retrieved_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column('metadata', postgresql.JSONB(), server_default='{}'),
    )
    op.create_index(op.f('ix_sources_research_request_id'), 'sources', ['research_request_id'])
    op.create_index(op.f('ix_sources_content_hash'), 'sources', ['content_hash'])

    # 3. Source Contents
    op.create_table(
        'source_contents',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column('source_id', postgresql.UUID(as_uuid=True), sa.ForeignKey('sources.id', ondelete='CASCADE'), nullable=False),
        sa.Column('content', sa.Text(), nullable=False),
        sa.Column('char_count', sa.Integer(), server_default='0', nullable=False),
    )
    op.create_index(op.f('ix_source_contents_source_id'), 'source_contents', ['source_id'], unique=True)

    # 4. Chunks with pgvector Vector(384)
    op.create_table(
        'chunks',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column('source_id', postgresql.UUID(as_uuid=True), sa.ForeignKey('sources.id', ondelete='CASCADE'), nullable=False),
        sa.Column('research_request_id', postgresql.UUID(as_uuid=True), sa.ForeignKey('research_requests.id', ondelete='CASCADE'), nullable=False),
        sa.Column('chunk_index', sa.Integer(), nullable=False),
        sa.Column('text', sa.Text(), nullable=False),
        sa.Column('token_count', sa.Integer(), server_default='0', nullable=False),
        sa.Column('embedding', Vector(384), nullable=True),
        sa.Column('metadata', postgresql.JSONB(), server_default='{}'),
    )
    op.create_index(op.f('ix_chunks_source_id'), 'chunks', ['source_id'])
    op.create_index(op.f('ix_chunks_research_request_id'), 'chunks', ['research_request_id'])


def downgrade() -> None:
    op.drop_table('chunks')
    op.drop_table('source_contents')
    op.drop_table('sources')
    op.drop_table('research_requests')
