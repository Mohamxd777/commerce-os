// All values are parameters. Monetary totals and comparisons stay in PostgreSQL.
export const orderSelect = `SELECT o.*, c.name AS customer_name, l.name AS location_name,
 COALESCE((SELECT sum(round(i.quantity*i.unit_price,4)) FROM sales_order_items i WHERE i.order_id=o.id),0)::text AS gross_total,
 COALESCE((SELECT sum(ri.credit_amount) FROM sales_returns r JOIN sales_return_items ri ON ri.return_id=r.id JOIN sales_order_items i ON i.id=ri.order_item_id WHERE r.order_id=o.id),0)::text AS returned_total,
 COALESCE((SELECT sum(CASE WHEN p.direction='payment' THEN p.amount ELSE -p.amount END) FROM sales_payments p WHERE p.order_id=o.id),0)::text AS paid_total
 FROM sales_orders o JOIN customers c ON c.id=o.customer_id JOIN locations l ON l.id=o.location_id`;
export async function findOrder(db, org, id, lock = false) {
  // Read totals in a fresh statement after acquiring the row lock. A concurrent
  // payment/return may commit while this transaction waits for the lock.
  if (lock) await db.query('SELECT id FROM sales_orders WHERE organization_id=$1 AND id=$2 FOR UPDATE', [org, id]);
  const result = await db.query(`${orderSelect} WHERE o.organization_id=$1 AND o.id=$2`, [org, id]);
  return result.rows[0];
}
export async function orderDetail(db, org, id) {
  const order = await findOrder(db, org, id);
  if (!order) return null;
  const items = await db.query(`SELECT i.*, s.sku_code, p.name AS product_name,
    COALESCE((SELECT sum(ri.quantity) FROM sales_return_items ri WHERE ri.order_item_id=i.id),0)::text AS returned_quantity
    FROM sales_order_items i JOIN skus s ON s.id=i.sku_id
    JOIN product_variants v ON v.id=s.product_variant_id JOIN products p ON p.id=v.product_id
    WHERE i.organization_id=$1 AND i.order_id=$2 ORDER BY s.sku_code`, [org, id]);
  const payments = await db.query('SELECT * FROM sales_payments WHERE organization_id=$1 AND order_id=$2 ORDER BY created_at DESC', [org, id]);
  const returns = await db.query(`SELECT r.*, (SELECT json_agg(ri.*) FROM sales_return_items ri WHERE ri.return_id=r.id) AS items FROM sales_returns r WHERE r.organization_id=$1 AND r.order_id=$2 ORDER BY created_at DESC`, [org, id]);
  const totals = await db.query(`SELECT ($1::numeric-$2::numeric)::text AS net_total, ($1::numeric-$2::numeric-$3::numeric)::text AS balance_due`, [order.gross_total, order.returned_total, order.paid_total]);
  return {
    ...order,
    ...totals.rows[0],
    items: items.rows,
    payments: payments.rows,
    returns: returns.rows
  };
}
export async function listOrders(db, org, {
  page,
  limit,
  search
}) {
  const filter = `WHERE o.organization_id=$1 AND (o.number ILIKE $2 OR c.name ILIKE $2)`;
  const rows = await db.query(`${orderSelect} ${filter} ORDER BY o.created_at DESC,o.id LIMIT $3 OFFSET $4`, [org, '%' + search + '%', limit, (page - 1) * limit]);
  const count = await db.query(`SELECT count(*) FROM sales_orders o JOIN customers c ON c.id=o.customer_id ${filter}`, [org, '%' + search + '%']);
  return {
    items: rows.rows,
    total: Number(count.rows[0].count)
  };
}
export async function report(db, org, {
  from,
  to
}) {
  const params = [org, from, to];
  const sales = await db.query(`SELECT currency,count(*)::int AS orders,sum(gross_total::numeric)::text AS gross_sales
    FROM (${orderSelect} WHERE o.organization_id=$1 AND o.status='fulfilled' AND o.fulfilled_at >= $2::date AND o.fulfilled_at < $3::date+interval '1 day') x GROUP BY currency ORDER BY currency`, params);
  const returns = await db.query(`SELECT o.currency,sum(ri.credit_amount)::text AS returns
    FROM sales_returns r JOIN sales_orders o ON o.id=r.order_id JOIN sales_return_items ri ON ri.return_id=r.id
    JOIN sales_order_items i ON i.id=ri.order_item_id WHERE r.organization_id=$1 AND r.created_at >= $2::date AND r.created_at < $3::date+interval '1 day' GROUP BY o.currency`, params);
  const payments = await db.query(`SELECT o.currency, sum(p.amount) FILTER(WHERE p.direction='payment')::text AS receipts,
    sum(p.amount) FILTER(WHERE p.direction='refund')::text AS refunds FROM sales_payments p JOIN sales_orders o ON o.id=p.order_id
    WHERE p.organization_id=$1 AND p.created_at >= $2::date AND p.created_at < $3::date+interval '1 day' GROUP BY o.currency`, params);
  const receivables = await db.query(`SELECT currency,sum(gross_total::numeric-returned_total::numeric-paid_total::numeric)::text AS balance_due
    FROM (${orderSelect} WHERE o.organization_id=$1 AND o.status='fulfilled') x GROUP BY currency`, [org]);
  const topProducts = await db.query(`SELECT o.currency,s.sku_code,p.name,sum(i.quantity)::text AS units,sum(round(i.quantity*i.unit_price,4))::text AS gross_sales
    FROM sales_order_items i JOIN sales_orders o ON o.id=i.order_id JOIN skus s ON s.id=i.sku_id
    JOIN product_variants v ON v.id=s.product_variant_id JOIN products p ON p.id=v.product_id
    WHERE o.organization_id=$1 AND o.status='fulfilled' AND o.fulfilled_at >= $2::date AND o.fulfilled_at < $3::date+interval '1 day'
    GROUP BY o.currency,s.sku_code,p.name ORDER BY sum(round(i.quantity*i.unit_price,4)) DESC LIMIT 20`, params);
  return {
    from,
    to,
    sales: sales.rows,
    returns: returns.rows,
    payments: payments.rows,
    receivables: receivables.rows,
    topProducts: topProducts.rows
  };
}
