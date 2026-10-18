"""benchmarks_and_evaluations

Revision ID: 004_evaluations
Revises: 003_okf_pipelines
Create Date: 2026-10-18 21:50:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = '004_evaluations'
down_revision: Union[str, None] = '003_okf_pipelines'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # 1. Benchmark Datasets
    op.create_table(
        'benchmark_datasets',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column('name', sa.String(length=255), unique=True, nullable=False),
        sa.Column('description', sa.Text(), nullable=True),
        sa.Column('question_count', sa.Integer(), server_default='0', nullable=False),
        sa.Column('questions', postgresql.JSONB(), server_default='[]', nullable=False),
        sa.Column('created_at', sa.DateTime(), server_default=sa.func.now(), nullable=False),
    )

    # 2. Benchmark Runs
    op.create_table(
        'benchmark_runs',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column('dataset_id', postgresql.UUID(as_uuid=True), sa.ForeignKey('benchmark_datasets.id', ondelete='CASCADE'), nullable=False),
        sa.Column('status', sa.String(length=50), server_default='running', nullable=False),
        sa.Column('total_questions', sa.Integer(), server_default='0', nullable=False),
        sa.Column('summary_stats', postgresql.JSONB(), server_default='{}', nullable=False),
        sa.Column('started_at', sa.DateTime(), server_default=sa.func.now(), nullable=False),
        sa.Column('completed_at', sa.DateTime(), nullable=True),
    )
    op.create_index(op.f('ix_benchmark_runs_dataset_id'), 'benchmark_runs', ['dataset_id'])

    # 3. Evaluation Results
    op.create_table(
        'evaluation_results',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column('benchmark_run_id', postgresql.UUID(as_uuid=True), sa.ForeignKey('benchmark_runs.id', ondelete='CASCADE'), nullable=True),
        sa.Column('research_request_id', postgresql.UUID(as_uuid=True), sa.ForeignKey('research_requests.id', ondelete='CASCADE'), nullable=True),
        sa.Column('question', sa.Text(), nullable=False),
        sa.Column('pipeline_type', sa.String(length=32), nullable=False),
        sa.Column('factual_score', sa.Float(), server_default='70.0', nullable=False),
        sa.Column('completeness_score', sa.Float(), server_default='70.0', nullable=False),
        sa.Column('citation_precision', sa.Float(), server_default='70.0', nullable=False),
        sa.Column('hallucination_rate', sa.Float(), server_default='10.0', nullable=False),
        sa.Column('composite_score', sa.Float(), server_default='75.0', nullable=False),
        sa.Column('latency_ms', sa.Float(), server_default='0.0', nullable=False),
        sa.Column('winner', sa.Boolean(), server_default='false', nullable=False),
        sa.Column('judge_rationale', sa.Text(), nullable=True),
        sa.Column('metrics_breakdown', postgresql.JSONB(), server_default='{}', nullable=False),
        sa.Column('created_at', sa.DateTime(), server_default=sa.func.now(), nullable=False),
    )
    op.create_index(op.f('ix_evaluation_results_benchmark_run_id'), 'evaluation_results', ['benchmark_run_id'])
    op.create_index(op.f('ix_evaluation_results_research_request_id'), 'evaluation_results', ['research_request_id'])
    op.create_index(op.f('ix_evaluation_results_pipeline_type'), 'evaluation_results', ['pipeline_type'])


def downgrade() -> None:
    op.drop_table('evaluation_results')
    op.drop_table('benchmark_runs')
    op.drop_table('benchmark_datasets')
