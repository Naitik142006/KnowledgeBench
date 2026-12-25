"""research_platform_redesign

Revision ID: 006_redesign
Revises: 005_automation
Create Date: 2026-11-13 18:00:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql
from pgvector.sqlalchemy import Vector

# revision identifiers, used by Alembic.
revision: str = '006_redesign'
down_revision: Union[str, None] = '005_automation'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

def upgrade() -> None:
    # 1. Collections
    op.create_table(
        'collections',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column('user_id', postgresql.UUID(as_uuid=True), sa.ForeignKey('users.id', ondelete='CASCADE'), nullable=False),
        sa.Column('name', sa.String(length=256), nullable=False),
        sa.Column('description', sa.Text(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index('ix_collections_user_id', 'collections', ['user_id'])

    # 2. Documents
    op.create_table(
        'documents',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column('owner_id', postgresql.UUID(as_uuid=True), sa.ForeignKey('users.id', ondelete='CASCADE'), nullable=False),
        sa.Column('title', sa.String(length=1024), nullable=False),
        sa.Column('authors', sa.Text(), server_default='', nullable=False),
        sa.Column('abstract', sa.Text(), server_default='', nullable=False),
        sa.Column('publication_year', sa.Integer(), nullable=True),
        sa.Column('source_type', sa.String(length=50), server_default='upload', nullable=False),
        sa.Column('source_identifier', sa.String(length=512), nullable=True),
        sa.Column('original_file_path', sa.Text(), nullable=True),
        sa.Column('content_hash', sa.String(length=64), nullable=False),
        sa.Column('processing_status', sa.String(length=50), server_default='uploaded', nullable=False),
        sa.Column('chunk_count', sa.Integer(), server_default='0', nullable=False),
        sa.Column('error_message', sa.Text(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index('ix_documents_owner_id', 'documents', ['owner_id'])
    op.create_index('ix_documents_title', 'documents', ['title'])
    op.create_index('ix_documents_content_hash', 'documents', ['content_hash'])
    op.create_index('ix_documents_processing_status', 'documents', ['processing_status'])

    # 3. CollectionDocuments junction
    op.create_table(
        'collection_documents',
        sa.Column('collection_id', postgresql.UUID(as_uuid=True), sa.ForeignKey('collections.id', ondelete='CASCADE'), primary_key=True),
        sa.Column('document_id', postgresql.UUID(as_uuid=True), sa.ForeignKey('documents.id', ondelete='CASCADE'), primary_key=True),
        sa.Column('added_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )

    # 4. Document Chunks
    op.create_table(
        'document_chunks',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column('document_id', postgresql.UUID(as_uuid=True), sa.ForeignKey('documents.id', ondelete='CASCADE'), nullable=False),
        sa.Column('chunk_index', sa.Integer(), nullable=False),
        sa.Column('content', sa.Text(), nullable=False),
        sa.Column('token_count', sa.Integer(), server_default='0', nullable=False),
        sa.Column('page_number', sa.Integer(), nullable=True),
        sa.Column('embedding', Vector(384), nullable=True),
        sa.Column('metadata_info', postgresql.JSONB(), server_default='{}', nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index('ix_document_chunks_document_id', 'document_chunks', ['document_id'])

    # 5. Research Sessions
    op.create_table(
        'research_sessions',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column('user_id', postgresql.UUID(as_uuid=True), sa.ForeignKey('users.id', ondelete='CASCADE'), nullable=False),
        sa.Column('collection_id', postgresql.UUID(as_uuid=True), sa.ForeignKey('collections.id', ondelete='SET NULL'), nullable=True),
        sa.Column('title', sa.String(length=512), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index('ix_research_sessions_user_id', 'research_sessions', ['user_id'])
    op.create_index('ix_research_sessions_collection_id', 'research_sessions', ['collection_id'])

    # 6. Research Messages
    op.create_table(
        'research_messages',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column('session_id', postgresql.UUID(as_uuid=True), sa.ForeignKey('research_sessions.id', ondelete='CASCADE'), nullable=False),
        sa.Column('role', sa.String(length=20), nullable=False),
        sa.Column('content', sa.Text(), nullable=False),
        sa.Column('citations', postgresql.JSONB(), server_default='[]', nullable=False),
        sa.Column('retrieval_metadata', postgresql.JSONB(), server_default='{}', nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index('ix_research_messages_session_id', 'research_messages', ['session_id'])

    # 7. Evaluation Records
    op.create_table(
        'evaluation_records',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column('session_id', postgresql.UUID(as_uuid=True), sa.ForeignKey('research_sessions.id', ondelete='CASCADE'), nullable=True),
        sa.Column('question', sa.Text(), nullable=False),
        sa.Column('factual_score', sa.Float(), nullable=True),
        sa.Column('completeness_score', sa.Float(), nullable=True),
        sa.Column('citation_precision', sa.Float(), nullable=True),
        sa.Column('hallucination_rate', sa.Float(), nullable=True),
        sa.Column('okf_enriched', sa.Boolean(), server_default='false', nullable=False),
        sa.Column('latency_ms', sa.Float(), server_default='0.0', nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index('ix_evaluation_records_session_id', 'evaluation_records', ['session_id'])

    # 8. Align legacy OKF tables with current SQLAlchemy models (idempotent inspection checks)
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    bundle_cols = {c['name'] for c in inspector.get_columns('okf_bundles')}
    if 'research_request_id' in bundle_cols:
        op.alter_column('okf_bundles', 'research_request_id', nullable=True)

    concept_cols = {c['name'] for c in inspector.get_columns('okf_concepts')}
    if 'document_id' not in concept_cols:
        op.add_column(
            'okf_concepts',
            sa.Column('document_id', postgresql.UUID(as_uuid=True), sa.ForeignKey('documents.id', ondelete='CASCADE'), nullable=True),
        )
        op.create_index('ix_okf_concepts_document_id', 'okf_concepts', ['document_id'])
    if 'key_facts' not in concept_cols:
        op.add_column(
            'okf_concepts',
            sa.Column('key_facts', postgresql.JSONB(), server_default='[]', nullable=False),
        )
    if 'limitations' not in concept_cols:
        op.add_column(
            'okf_concepts',
            sa.Column('limitations', postgresql.JSONB(), server_default='[]', nullable=False),
        )
    if 'bundle_id' in concept_cols:
        op.alter_column('okf_concepts', 'bundle_id', nullable=True)
    if 'confidence_score' in concept_cols:
        op.alter_column('okf_concepts', 'confidence_score', nullable=True)

    rel_cols = {c['name'] for c in inspector.get_columns('okf_relations')}
    if 'bundle_id' in rel_cols:
        op.alter_column('okf_relations', 'bundle_id', nullable=True)
    if 'source_concept_id' not in rel_cols:
        op.add_column(
            'okf_relations',
            sa.Column('source_concept_id', postgresql.UUID(as_uuid=True), sa.ForeignKey('okf_concepts.id', ondelete='CASCADE'), nullable=True),
        )
        op.create_index('ix_okf_relations_source_concept_id', 'okf_relations', ['source_concept_id'])
    if 'target_concept_id' not in rel_cols:
        op.add_column(
            'okf_relations',
            sa.Column('target_concept_id', postgresql.UUID(as_uuid=True), sa.ForeignKey('okf_concepts.id', ondelete='CASCADE'), nullable=True),
        )
        op.create_index('ix_okf_relations_target_concept_id', 'okf_relations', ['target_concept_id'])
    if 'evidence_reference' not in rel_cols:
        op.add_column('okf_relations', sa.Column('evidence_reference', sa.Text(), nullable=True))
    if 'validation_status' not in rel_cols:
        op.add_column(
            'okf_relations',
            sa.Column('validation_status', sa.String(length=32), server_default='unvalidated', nullable=False),
        )
    else:
        op.alter_column('okf_relations', 'validation_status', server_default='unvalidated')

def downgrade() -> None:
    op.drop_table('evaluation_records')
    op.drop_table('research_messages')
    op.drop_table('research_sessions')
    op.drop_table('document_chunks')
    op.drop_table('collection_documents')
    op.drop_table('documents')
    op.drop_table('collections')

