import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool, closeDatabase } from '../src/config/database.js';
const suffix = randomUUID().slice(0, 8);
let org, cookie, otherOrg, otherCookie, user, sku, location, customer, order;
const userIds = [];
const orgIds = [];
const api = (method, path, body, organization = org, session = cookie) => request(app)[method]('/api' + path).set('Cookie', session).set('x-organization-id', organization).send(body);
const expect = (r, status) => {
  assert.equal(r.status, status, JSON.stringify(r.body));
  return r.body.data;
};
before(async () => {
  for (let i = 0; i < 2; i++) {
    const r = await request(app).post('/api/auth/register').send({
      email: `sales-${suffix}-${i}@example.com`,
      password: 'SalesFoundation123',
      displayName: 'Sales Owner',
      organizationName: `Sales ${suffix} ${i}`
    });
    const data = expect(r, 201);
    userIds.push(data.user.id);
    orgIds.push(data.organization.id);
    if (i === 0) {
      org = data.organization.id;
      user = data.user.id;
      cookie = r.headers['set-cookie'];
    } else {
      otherOrg = data.organization.id;
      otherCookie = r.headers['set-cookie'];
    }
  }
  const category = expect(await api('post', '/categories', {
    name: 'Sales test'
  }), 201);
  const product = expect(await api('post', '/products', {
    name: 'Sales product',
    categoryId: category.id,
    status: 'active',
    variants: [{
      name: 'Default',
      skus: [{
        skuCode: 'SALE-' + suffix,
        isActive: true,
        serialTrackingEnabled: false,
        barcodes: []
      }]
    }]
  }), 201);
  sku = product.variants[0].skus[0].id;
  location = expect(await api('post', '/locations', {
    name: 'Sales warehouse',
    code: 'SALE-' + suffix,
    locationType: 'warehouse',
    countryCode: 'EG',
    timezone: 'Africa/Cairo'
  }), 201).id;
  customer = expect(await api('post', '/sales/customers', {
    name: 'Test customer'
  }), 201).id;
  expect(await api('post', '/inventory/adjustments', {
    skuId: sku,
    locationId: location,
    direction: 'in',
    stockBucket: 'available',
    quantity: '10',
    reason: 'Initial stock'
  }), 201);
});
after(async () => {
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    await db.query("SET LOCAL session_replication_role='replica'");
    for (const table of ['sales_payments', 'sales_return_items', 'sales_returns', 'sales_order_items', 'sales_orders', 'customers', 'inventory_movements', 'inventory_balances', 'sku_barcodes', 'skus', 'product_variants', 'products', 'categories', 'locations']) await db.query(`DELETE FROM ${table} WHERE organization_id=ANY($1::uuid[])`, [orgIds]);
    await db.query('DELETE FROM user_sessions WHERE user_id=ANY($1::uuid[])', [userIds]);
    await db.query('DELETE FROM membership_roles WHERE membership_id IN (SELECT id FROM organization_memberships WHERE organization_id=ANY($1::uuid[]))', [orgIds]);
    await db.query('DELETE FROM organization_memberships WHERE organization_id=ANY($1::uuid[])', [orgIds]);
    await db.query('DELETE FROM organizations WHERE id=ANY($1::uuid[])', [orgIds]);
    await db.query('DELETE FROM users WHERE id=ANY($1::uuid[])', [userIds]);
    await db.query('COMMIT');
  } catch (e) {
    await db.query('ROLLBACK');
    throw e;
  } finally {
    db.release();
    await closeDatabase();
  }
});
const draft = quantity => api('post', '/sales/orders', {
  customerId: customer,
  locationId: location,
  currency: 'EGP',
  items: [{
    skuId: sku,
    quantity,
    unitPrice: '12.3456'
  }]
});
describe('Local sales workflow', {
  concurrency: false
}, () => {
  it('creates exact totals without consuming stock and rejects malformed lines', async () => {
    order = expect(await draft('3'), 201);
    assert.equal(order.gross_total, '37.0368');
    const stock = await pool.query("SELECT quantity FROM inventory_balances WHERE organization_id=$1 AND sku_id=$2 AND stock_bucket='available'", [org, sku]);
    assert.equal(stock.rows[0].quantity, '10.0000');
    expect(await draft('-1'), 400);
    expect(await api('post', '/sales/orders', {
      customerId: customer,
      locationId: location,
      currency: 'EGP',
      items: [{
        skuId: sku,
        quantity: '1',
        unitPrice: '1'
      }, {
        skuId: sku,
        quantity: '1',
        unitPrice: '1'
      }]
    }), 400);
  });
  it('isolates organizations and requires sales management permission', async () => {
    expect(await api('get', '/sales/orders/' + order.id, undefined, otherOrg, otherCookie), 404);
    expect(await api('get', '/sales/orders/' + order.id, undefined, org, otherCookie), 403);
    const membership = await pool.query('SELECT id FROM organization_memberships WHERE user_id=$1 AND organization_id=$2', [user, org]);
    await pool.query(`UPDATE membership_roles SET role_id=(SELECT id FROM roles WHERE slug='member' AND organization_id IS NULL) WHERE membership_id=$1`, [membership.rows[0].id]);
    try {
      expect(await draft('1'), 403);
      expect(await api('get', '/sales/orders'), 200);
    } finally {
      await pool.query(`UPDATE membership_roles SET role_id=(SELECT id FROM roles WHERE slug='owner' AND organization_id IS NULL) WHERE membership_id=$1`, [membership.rows[0].id]);
    }
  });
  it('fulfills concurrently exactly once and cannot cancel a fulfilled order', async () => {
    const results = await Promise.all([api('post', '/sales/orders/' + order.id + '/fulfill', {}), api('post', '/sales/orders/' + order.id + '/fulfill', {})]);
    results.forEach(r => expect(r, 200));
    const count = await pool.query("SELECT count(*) FROM inventory_movements WHERE organization_id=$1 AND reference_id=$2 AND movement_type='SALE'", [org, order.id]);
    assert.equal(count.rows[0].count, '1');
    expect(await api('post', '/sales/orders/' + order.id + '/cancel', {}), 409);
  });
  it('rolls back fulfillment when stock is insufficient', async () => {
    const big = expect(await draft('8'), 201);
    expect(await api('post', '/sales/orders/' + big.id + '/fulfill', {}), 409);
    assert.equal(expect(await api('get', '/sales/orders/' + big.id), 200).status, 'draft');
    expect(await api('post', '/sales/orders/' + big.id + '/cancel', {}), 200);
  });
  it('records exact payment, retries once, rejects overpayment and conflicting retries', async () => {
    const body = {
      idempotencyKey: randomUUID(),
      direction: 'payment',
      amount: '37.0368',
      method: 'cash'
    };
    expect(await api('post', '/sales/orders/' + order.id + '/payments', body), 201);
    const repeated = expect(await api('post', '/sales/orders/' + order.id + '/payments', body), 201);
    assert.equal(repeated.payments.length, 1);
    assert.equal(Number(repeated.balance_due), 0);
    expect(await api('post', '/sales/orders/' + order.id + '/payments', {
      ...body,
      amount: '1'
    }), 409);
    expect(await api('post', '/sales/orders/' + order.id + '/payments', {
      ...body,
      idempotencyKey: randomUUID(),
      amount: '1'
    }), 409);
  });
  it('receives partial damaged returns exactly once and limits cumulative returns', async () => {
    const body = {
      idempotencyKey: randomUUID(),
      reason: 'Damaged on delivery',
      items: [{
        orderItemId: order.items[0].id,
        quantity: '1',
        stockBucket: 'damaged'
      }]
    };
    expect(await api('post', '/sales/orders/' + order.id + '/returns', body), 201);
    const repeated = expect(await api('post', '/sales/orders/' + order.id + '/returns', body), 201);
    assert.equal(repeated.returns.length, 1);
    assert.equal(Number(repeated.returned_total), 12.3456);
    expect(await api('post', '/sales/orders/' + order.id + '/returns', {
      ...body,
      reason: 'Changed'
    }), 409);
    expect(await api('post', '/sales/orders/' + order.id + '/returns', {
      ...body,
      idempotencyKey: randomUUID(),
      items: [{
        ...body.items[0],
        quantity: '3'
      }]
    }), 409);
    const stock = await pool.query("SELECT quantity FROM inventory_balances WHERE organization_id=$1 AND sku_id=$2 AND stock_bucket='damaged'", [org, sku]);
    assert.equal(stock.rows[0].quantity, '1.0000');
  });
  it('refunds only return credit and rejects excessive or duplicate refunds', async () => {
    const body = {
      idempotencyKey: randomUUID(),
      direction: 'refund',
      amount: '12.3456',
      method: 'bank',
      reference: 'Refund 1'
    };
    expect(await api('post', '/sales/orders/' + order.id + '/payments', {
      ...body,
      amount: '13'
    }), 409);
    expect(await api('post', '/sales/orders/' + order.id + '/payments', body), 201);
    const repeated = expect(await api('post', '/sales/orders/' + order.id + '/payments', body), 201);
    assert.equal(repeated.payments.length, 2);
    assert.equal(Number(repeated.balance_due), 0);
    expect(await api('post', '/sales/orders/' + order.id + '/payments', {
      ...body,
      idempotencyKey: randomUUID()
    }), 409);
  });
  it('reports sales, cash, returns and receivables by currency', async () => {
    const report = expect(await api('get', '/sales/reports'), 200);
    assert.equal(report.sales[0].currency, 'EGP');
    assert.equal(report.sales[0].orders, 1);
    assert.equal(Number(report.returns[0].returns), 12.3456);
    assert.equal(Number(report.receivables[0].balance_due), 0);
    expect(await api('get', '/sales/reports?from=2026-12-20&to=2026-12-01'), 400);
    const empty = expect(await api('get', '/sales/reports', undefined, otherOrg, otherCookie), 200);
    assert.equal(empty.sales.length, 0);
  });
  it('serializes competing payments and competing returns using fresh totals', async () => {
    const sale = expect(await draft('1'), 201);
    expect(await api('post', '/sales/orders/' + sale.id + '/fulfill', {}), 200);
    const payment = () => api('post', '/sales/orders/' + sale.id + '/payments', {
      idempotencyKey: randomUUID(),
      direction: 'payment',
      amount: '12.3456',
      method: 'cash'
    });
    const payments = await Promise.all([payment(), payment()]);
    assert.deepEqual(payments.map(r => r.status).sort(), [201, 409]);
    const receive = () => api('post', '/sales/orders/' + sale.id + '/returns', {
      idempotencyKey: randomUUID(),
      reason: 'Concurrent return',
      items: [{
        orderItemId: sale.items[0].id,
        quantity: '1',
        stockBucket: 'available'
      }]
    });
    const returns = await Promise.all([receive(), receive()]);
    assert.deepEqual(returns.map(r => r.status).sort(), [201, 409]);
  });
  it('credits fractional partial returns cumulatively without rounding drift', async () => {
    const sale = expect(await api('post', '/sales/orders', {
      customerId: customer,
      locationId: location,
      currency: 'USD',
      items: [{
        skuId: sku,
        quantity: '0.0003',
        unitPrice: '0.5'
      }]
    }), 201);
    assert.equal(sale.gross_total, '0.0002');
    expect(await api('post', '/sales/orders/' + sale.id + '/fulfill', {}), 200);
    for (let i = 0; i < 3; i++) expect(await api('post', '/sales/orders/' + sale.id + '/returns', {
      idempotencyKey: randomUUID(),
      reason: 'Fractional return',
      items: [{
        orderItemId: sale.items[0].id,
        quantity: '0.0001',
        stockBucket: 'available'
      }]
    }), 201);
    const returned = expect(await api('get', '/sales/orders/' + sale.id), 200);
    assert.equal(returned.returned_total, '0.0002');
    assert.equal(Number(returned.net_total), 0);
    const report = expect(await api('get', '/sales/reports'), 200);
    assert.deepEqual(report.sales.map(r => r.currency), ['EGP', 'USD']);
  });
});
