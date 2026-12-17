import { randomUUID } from 'node:crypto';
import { pool } from '../config/database.js';
import * as model from '../models/salesModel.js';
import { appendMovement, findActiveSku, findActiveLocation } from '../models/inventoryModel.js';
import { AppError } from '../utils/AppError.js';
import { translateInventoryError } from './inventoryErrors.js';
async function transaction(work) {
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    const result = await work(db);
    await db.query('COMMIT');
    return result;
  } catch (error) {
    await db.query('ROLLBACK');
    throw translateInventoryError(error);
  } finally {
    db.release();
  }
}
function requireOrder(order) {
  if (!order) throw new AppError(404, 'ORDER_NOT_FOUND', 'Sales order not found.');
  return order;
}
function requireFulfilled(order) {
  if (order.status !== 'fulfilled') throw new AppError(409, 'ORDER_NOT_FULFILLED', 'Fulfill the order before recording payments or returns.');
}
const sameDecimal = (a, b) => {
  const scaled = value => {
    const [whole, fraction = ''] = String(value).split('.');
    return BigInt(whole) * 10000n + BigInt(fraction.padEnd(4, '0'));
  };
  return scaled(a) === scaled(b);
};
export async function customers(org, {
  page,
  limit,
  search
}) {
  const result = await pool.query(`SELECT *,count(*) OVER()::int AS total_count FROM customers WHERE organization_id=$1 AND (name ILIKE $2 OR COALESCE(email,'') ILIKE $2) ORDER BY name,id LIMIT $3 OFFSET $4`, [org, '%' + search + '%', limit, (page - 1) * limit]);
  return {
    items: result.rows,
    total: result.rows[0]?.total_count ?? 0
  };
}
export async function createCustomer(org, input) {
  const result = await pool.query('INSERT INTO customers(organization_id,name,email,phone,address) VALUES($1,$2,$3,$4,$5) RETURNING *', [org, input.name, input.email || null, input.phone || null, input.address || null]);
  return result.rows[0];
}
export const listOrders = (org, q) => model.listOrders(pool, org, q);
export async function getOrder(org, id) {
  return requireOrder(await model.orderDetail(pool, org, id));
}
export const report = (org, q) => model.report(pool, org, q);
export async function createOrder(org, user, input) {
  return transaction(async db => {
    const customer = await db.query('SELECT id FROM customers WHERE organization_id=$1 AND id=$2', [org, input.customerId]);
    if (!customer.rowCount) throw new AppError(404, 'CUSTOMER_NOT_FOUND', 'Customer not found.');
    const location = await findActiveLocation(db, {
      organizationId: org,
      id: input.locationId
    });
    if (location?.status !== 'active') throw new AppError(400, 'LOCATION_NOT_ACTIVE', 'Choose an active location.');
    const result = await db.query(`INSERT INTO sales_orders(organization_id,customer_id,location_id,number,currency,notes,created_by) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id`, [org, input.customerId, input.locationId, 'SO-' + randomUUID(), input.currency, input.notes ?? null, user]);
    const id = result.rows[0].id;
    for (const item of input.items) {
      const sku = await findActiveSku(db, {
        organizationId: org,
        id: item.skuId
      });
      if (!sku?.is_active) throw new AppError(400, 'SKU_NOT_ACTIVE', 'Choose an active SKU from this organization.');
      if (sku.serial_tracking_enabled) throw new AppError(400, 'SERIAL_SALES_DEFERRED', 'Serial-tracked SKUs require a serial-instance workflow.');
      await db.query('INSERT INTO sales_order_items(organization_id,order_id,sku_id,quantity,unit_price) VALUES($1,$2,$3,$4::numeric,$5::numeric)', [org, id, item.skuId, item.quantity, item.unitPrice]);
    }
    return model.orderDetail(db, org, id);
  });
}
export async function transition(org, user, id, action) {
  return transaction(async db => {
    const order = requireOrder(await model.findOrder(db, org, id, true));
    const target = action === 'fulfill' ? 'fulfilled' : 'cancelled';
    if (order.status === target) return model.orderDetail(db, org, id);
    if (order.status !== 'draft') throw new AppError(409, 'INVALID_ORDER_STATE', 'Only draft orders can be fulfilled or cancelled.');
    if (target === 'fulfilled') {
      const location = await findActiveLocation(db, {
        organizationId: org,
        id: order.location_id
      });
      if (location?.status !== 'active') throw new AppError(409, 'LOCATION_NOT_ACTIVE', 'The location is no longer active.');
      const items = await db.query('SELECT * FROM sales_order_items WHERE organization_id=$1 AND order_id=$2 ORDER BY sku_id', [org, id]);
      for (const item of items.rows) {
        const sku = await findActiveSku(db, {
          organizationId: org,
          id: item.sku_id
        });
        if (!sku?.is_active || sku.serial_tracking_enabled) throw new AppError(409, 'SKU_NOT_ACTIVE', 'Order contains an inactive or serial-tracked SKU.');
        await appendMovement(db, {
          organizationId: org,
          skuId: item.sku_id,
          locationId: order.location_id,
          movementType: 'SALE',
          quantity: '-' + item.quantity,
          stockBucket: 'available',
          referenceType: 'future_sale',
          referenceId: id,
          idempotencyKey: 'sale:' + item.id,
          createdBy: user,
          reason: 'Sales order ' + order.number
        });
      }
    }
    await db.query(`UPDATE sales_orders SET status=$3::varchar,fulfilled_at=CASE WHEN $3::varchar='fulfilled' THEN now() ELSE NULL END WHERE organization_id=$1 AND id=$2`, [org, id, target]);
    return model.orderDetail(db, org, id);
  });
}
export async function createReturn(org, user, id, input) {
  return transaction(async db => {
    const order = requireOrder(await model.findOrder(db, org, id, true));
    requireFulfilled(order);
    const prior = await db.query('SELECT * FROM sales_returns WHERE organization_id=$1 AND idempotency_key=$2', [org, input.idempotencyKey]);
    if (prior.rowCount) {
      const oldItems = await db.query('SELECT order_item_id,quantity,stock_bucket FROM sales_return_items WHERE return_id=$1', [prior.rows[0].id]);
      const same = prior.rows[0].order_id === id && prior.rows[0].reason === input.reason && oldItems.rows.length === input.items.length && input.items.every(i => oldItems.rows.some(o => o.order_item_id === i.orderItemId && sameDecimal(o.quantity, i.quantity) && o.stock_bucket === i.stockBucket));
      if (!same) throw new AppError(409, 'IDEMPOTENCY_CONFLICT', 'This request key was already used with different return details.');
      return model.orderDetail(db, org, id);
    }
    const result = await db.query('INSERT INTO sales_returns(organization_id,order_id,idempotency_key,reason,created_by) VALUES($1,$2,$3,$4,$5) RETURNING id', [org, id, input.idempotencyKey, input.reason, user]);
    const returnId = result.rows[0].id;
    for (const item of [...input.items].sort((a, b) => a.orderItemId.localeCompare(b.orderItemId))) {
      const line = await db.query(`SELECT i.*, ($4::numeric <= i.quantity-returned.quantity) AS allowed, (round((returned.quantity+$4::numeric)*i.unit_price,4)-round(returned.quantity*i.unit_price,4))::text AS credit FROM sales_order_items i CROSS JOIN LATERAL (SELECT COALESCE(sum(ri.quantity),0) AS quantity FROM sales_return_items ri WHERE ri.order_item_id=i.id) returned WHERE i.organization_id=$1 AND i.order_id=$2 AND i.id=$3`, [org, id, item.orderItemId, item.quantity]);
      if (!line.rows[0]?.allowed) throw new AppError(409, 'RETURN_EXCEEDS_SALE', 'Return quantity exceeds the remaining sold quantity.');
      await db.query('INSERT INTO sales_return_items(organization_id,return_id,order_item_id,quantity,stock_bucket,credit_amount) VALUES($1,$2,$3,$4::numeric,$5,$6::numeric)', [org, returnId, item.orderItemId, item.quantity, item.stockBucket, line.rows[0].credit]);
      await appendMovement(db, {
        organizationId: org,
        skuId: line.rows[0].sku_id,
        locationId: order.location_id,
        movementType: 'SALE_RETURN',
        quantity: item.quantity,
        stockBucket: item.stockBucket,
        referenceType: 'future_sale_return',
        referenceId: returnId,
        idempotencyKey: 'sale-return:' + returnId + ':' + item.orderItemId,
        createdBy: user,
        reason: input.reason
      });
    }
    return model.orderDetail(db, org, id);
  });
}
export async function createPayment(org, user, id, input) {
  return transaction(async db => {
    const order = requireOrder(await model.findOrder(db, org, id, true));
    requireFulfilled(order);
    const prior = await db.query('SELECT * FROM sales_payments WHERE organization_id=$1 AND idempotency_key=$2', [org, input.idempotencyKey]);
    if (prior.rowCount) {
      const p = prior.rows[0];
      if (p.order_id !== id || p.direction !== input.direction || !sameDecimal(p.amount, input.amount) || p.method !== input.method || (p.reference ?? '') !== (input.reference ?? '')) throw new AppError(409, 'IDEMPOTENCY_CONFLICT', 'This request key was already used with different payment details.');
      return model.orderDetail(db, org, id);
    }
    const check = await db.query(`SELECT CASE WHEN $4='payment' THEN $1::numeric-$2::numeric-$3::numeric >= $5::numeric ELSE $3::numeric-GREATEST($1::numeric-$2::numeric,0) >= $5::numeric END AS allowed`, [order.gross_total, order.returned_total, order.paid_total, input.direction, input.amount]);
    if (!check.rows[0].allowed) throw new AppError(409, 'INVALID_PAYMENT_AMOUNT', 'Payment exceeds the balance due, or refund exceeds the credit created by returns.');
    await db.query('INSERT INTO sales_payments(organization_id,order_id,idempotency_key,direction,amount,method,reference,created_by) VALUES($1,$2,$3,$4,$5::numeric,$6,$7,$8)', [org, id, input.idempotencyKey, input.direction, input.amount, input.method, input.reference ?? null, user]);
    return model.orderDetail(db, org, id);
  });
}
