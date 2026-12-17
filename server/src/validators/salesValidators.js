import { z } from 'zod';
const uuid = z.string().uuid();
const decimal = (positive = false) => z.union([z.string(), z.number().finite()]).transform(String).refine(v => /^\d{1,12}(\.\d{1,4})?$/.test(v) && (!positive || Number(v) > 0), 'Use a valid positive decimal with at most four decimal places.');
const request = (body, params = z.object({}), query = z.object({})) => z.object({
  body,
  params,
  query
});
const id = z.object({
  id: uuid
});
export const customerSchema = request(z.object({
  name: z.string().trim().min(1).max(160),
  email: z.union([z.string().email().max(254), z.literal('')]).optional(),
  phone: z.string().trim().max(60).optional(),
  address: z.string().trim().max(2000).optional()
}));
export const listSalesSchema = request(z.object({}).default({}), z.object({}), z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  search: z.string().trim().max(160).default('')
}));
export const orderSchema = request(z.object({
  customerId: uuid,
  locationId: uuid,
  currency: z.string().regex(/^[A-Z]{3}$/),
  notes: z.string().trim().max(2000).optional(),
  items: z.array(z.object({
    skuId: uuid,
    quantity: decimal(true),
    unitPrice: decimal()
  })).min(1).max(100).refine(items => new Set(items.map(i => i.skuId)).size === items.length, 'Each SKU must appear once.')
}));
export const salesIdSchema = request(z.object({}).default({}), id);
export const returnSchema = request(z.object({
  idempotencyKey: uuid,
  reason: z.string().trim().min(1).max(500),
  items: z.array(z.object({
    orderItemId: uuid,
    quantity: decimal(true),
    stockBucket: z.enum(['available', 'quarantine', 'damaged'])
  })).min(1).max(100).refine(items => new Set(items.map(i => i.orderItemId)).size === items.length, 'Each line must appear once.')
}), id);
export const paymentSchema = request(z.object({
  idempotencyKey: uuid,
  direction: z.enum(['payment', 'refund']),
  amount: decimal(true),
  method: z.enum(['cash', 'bank', 'card', 'other']),
  reference: z.string().trim().max(160).optional()
}), id);
export const reportSchema = request(z.object({}).default({}), z.object({}), z.object({
  from: z.string().date().default('2000-01-01'),
  to: z.string().date().default('2100-01-01')
}).refine(v => v.from <= v.to, 'Start date must precede end date.'));
