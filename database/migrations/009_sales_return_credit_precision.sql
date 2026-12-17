-- Preserve the exact incremental credit for partial returns. Rounding the
-- cumulative returned quantity prevents repeated partial returns over-crediting.
ALTER TABLE sales_return_items ADD COLUMN credit_amount NUMERIC(19,4);
WITH credits AS (
 SELECT ri.id,
 round(sum(ri.quantity) OVER w * i.unit_price,4)
 - round((sum(ri.quantity) OVER w - ri.quantity) * i.unit_price,4) AS credit
 FROM sales_return_items ri JOIN sales_order_items i ON i.id=ri.order_item_id
 JOIN sales_returns r ON r.id=ri.return_id
 WINDOW w AS (PARTITION BY ri.order_item_id ORDER BY r.created_at,r.id ROWS UNBOUNDED PRECEDING)
)
UPDATE sales_return_items ri SET credit_amount=c.credit FROM credits c WHERE c.id=ri.id;
ALTER TABLE sales_return_items ALTER COLUMN credit_amount SET NOT NULL;
ALTER TABLE sales_return_items ADD CONSTRAINT sales_return_credit_nonnegative CHECK(credit_amount>=0);
