"""one cart line per product

Revision ID: b5e1c2d3a4f6
Revises: 3608227d352a
Create Date: 2026-12-06 18:00:00

"""
from typing import Sequence, Union

from alembic import op

revision: str = "b5e1c2d3a4f6"
down_revision: Union[str, Sequence[str], None] = "3608227d352a"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Merge duplicate lines (created by concurrent "add to cart" requests) into one.
    op.execute(
        """
        WITH ranked AS (
            SELECT uid,
                   cart_uid,
                   product_uid,
                   SUM(quantity) OVER (PARTITION BY cart_uid, product_uid) AS total,
                   ROW_NUMBER() OVER (PARTITION BY cart_uid, product_uid ORDER BY created_at, uid) AS rn
            FROM cart_items
        )
        UPDATE cart_items AS ci
        SET quantity = ranked.total
        FROM ranked
        WHERE ci.uid = ranked.uid AND ranked.rn = 1
        """
    )
    op.execute(
        """
        DELETE FROM cart_items
        WHERE uid IN (
            SELECT uid FROM (
                SELECT uid,
                       ROW_NUMBER() OVER (PARTITION BY cart_uid, product_uid ORDER BY created_at, uid) AS rn
                FROM cart_items
            ) ranked
            WHERE rn > 1
        )
        """
    )
    op.create_unique_constraint("uq_cart_items_cart_product", "cart_items", ["cart_uid", "product_uid"])


def downgrade() -> None:
    op.drop_constraint("uq_cart_items_cart_product", "cart_items", type_="unique")
