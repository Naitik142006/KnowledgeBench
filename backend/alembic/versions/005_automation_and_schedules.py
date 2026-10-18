"""automation_and_schedules

Revision ID: 005_automation
Revises: 004_evaluations
Create Date: 2026-10-18 22:00:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = '005_automation'
down_revision: Union[str, None] = '004_evaluations'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # 1. Schedules
    op.create_table(
        'schedules',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column('name', sa.String(length=255), nullable=False),
        sa.Column('query', sa.Text(), nullable=False),
        sa.Column('sources', postgresql.JSONB(), server_default='[]', nullable=False),
        sa.Column('frequency', sa.String(length=50), server_default='weekly', nullable=False),
        sa.Column('cron_expression', sa.String(length=100), server_default='0 9 * * 1', nullable=False),
        sa.Column('is_active', sa.Boolean(), server_default='true', nullable=False),
        sa.Column('last_run_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('next_run_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index(op.f('ix_schedules_is_active'), 'schedules', ['is_active'])

    # 2. Job Runs
    op.create_table(
        'job_runs',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column('schedule_id', postgresql.UUID(as_uuid=True), sa.ForeignKey('schedules.id', ondelete='SET NULL'), nullable=True),
        sa.Column('job_type', sa.String(length=50), server_default='source_refresh', nullable=False),
        sa.Column('status', sa.String(length=50), server_default='pending', nullable=False),
        sa.Column('started_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column('completed_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('duration_ms', sa.Integer(), nullable=True),
        sa.Column('sources_checked', sa.Integer(), server_default='0', nullable=False),
        sa.Column('sources_updated', sa.Integer(), server_default='0', nullable=False),
        sa.Column('sources_skipped', sa.Integer(), server_default='0', nullable=False),
        sa.Column('concepts_extracted', sa.Integer(), server_default='0', nullable=False),
        sa.Column('error_message', sa.Text(), nullable=True),
        sa.Column('run_metadata', postgresql.JSONB(), server_default='{}', nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index(op.f('ix_job_runs_schedule_id'), 'job_runs', ['schedule_id'])
    op.create_index(op.f('ix_job_runs_status'), 'job_runs', ['status'])

    # 3. Change Alerts
    op.create_table(
        'change_alerts',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column('job_run_id', postgresql.UUID(as_uuid=True), sa.ForeignKey('job_runs.id', ondelete='CASCADE'), nullable=False),
        sa.Column('schedule_id', postgresql.UUID(as_uuid=True), sa.ForeignKey('schedules.id', ondelete='SET NULL'), nullable=True),
        sa.Column('alert_type', sa.String(length=50), server_default='regression', nullable=False),
        sa.Column('severity', sa.String(length=50), server_default='medium', nullable=False),
        sa.Column('title', sa.String(length=255), nullable=False),
        sa.Column('description', sa.Text(), nullable=False),
        sa.Column('previous_score', sa.Float(), nullable=True),
        sa.Column('new_score', sa.Float(), nullable=True),
        sa.Column('score_delta', sa.Float(), nullable=True),
        sa.Column('is_acknowledged', sa.Boolean(), server_default='false', nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index(op.f('ix_change_alerts_job_run_id'), 'change_alerts', ['job_run_id'])
    op.create_index(op.f('ix_change_alerts_schedule_id'), 'change_alerts', ['schedule_id'])
    op.create_index(op.f('ix_change_alerts_is_acknowledged'), 'change_alerts', ['is_acknowledged'])


def downgrade() -> None:
    op.drop_table('change_alerts')
    op.drop_table('job_runs')
    op.drop_table('schedules')
