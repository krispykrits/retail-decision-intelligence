"""Store the external holiday calendar and its refresh status."""

from alembic import op

from retail_api.external.schema_v1 import metadata

revision = "0007_external_calendar"
down_revision = "0006_forecast_accuracy"
branch_labels = None
depends_on = None


def upgrade() -> None:
    metadata.create_all(op.get_bind(), checkfirst=False)


def downgrade() -> None:
    metadata.drop_all(op.get_bind(), checkfirst=False)
