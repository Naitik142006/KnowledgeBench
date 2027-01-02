"""okf_timestamptz

Revision ID: 009_okf_timestamptz
Revises: 008_okf_provenance
Create Date: 2027-01-03 01:40:00.000000

Converts legacy naive TIMESTAMP columns created in 003_okf_pipelines to
TIMESTAMPTZ on PostgreSQL so timezone-aware UTC datetimes from asyncpg /
SQLAlchemy insert cleanly into okf_bundles, okf_concepts, and okf_relations.
"""
from typing import Sequence, Union
from alembic import op

revision: str = "009_okf_timestamptz"
down_revision: Union[str, None] = "008_okf_provenance"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name != "postgresql":
        return

    for table in ("okf_bundles", "okf_concepts", "okf_relations"):
        op.execute(
            f"ALTER TABLE {table} "
            f"ALTER COLUMN created_at TYPE TIMESTAMPTZ "
            f"USING created_at AT TIME ZONE 'UTC'"
        )


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name != "postgresql":
        return

    for table in ("okf_bundles", "okf_concepts", "okf_relations"):
        op.execute(
            f"ALTER TABLE {table} "
            f"ALTER COLUMN created_at TYPE TIMESTAMP WITHOUT TIME ZONE "
            f"USING created_at AT TIME ZONE 'UTC'"
        )
