import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { authorize } from '../middleware/authorize.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import * as schemas from '../validators/salesValidators.js';
import * as service from '../services/salesService.js';
export const salesRouter = Router();
salesRouter.use('/sales', authenticate);
const route = (method, path, permission, schema, handler, status = 200) => salesRouter[method]('/sales' + path, authorize(permission), validate(schema), asyncHandler(async (req, res) => res.status(status).json(await handler(req))));
const list = fn => async req => {
  const result = await fn(req.organizationId, req.validated.query);
  return {
    data: result.items,
    meta: {
      total: result.total,
      page: req.validated.query.page,
      limit: req.validated.query.limit
    }
  };
};
route('get', '/customers', 'sales.read', schemas.listSalesSchema, list(service.customers));
route('post', '/customers', 'sales.manage', schemas.customerSchema, async r => ({
  data: await service.createCustomer(r.organizationId, r.validated.body)
}), 201);
route('get', '/orders', 'sales.read', schemas.listSalesSchema, list(service.listOrders));
route('post', '/orders', 'sales.manage', schemas.orderSchema, async r => ({
  data: await service.createOrder(r.organizationId, r.user.id, r.validated.body)
}), 201);
route('get', '/orders/:id', 'sales.read', schemas.salesIdSchema, async r => ({
  data: await service.getOrder(r.organizationId, r.validated.params.id)
}));
for (const action of ['fulfill', 'cancel']) route('post', '/orders/:id/' + action, 'sales.manage', schemas.salesIdSchema, async r => ({
  data: await service.transition(r.organizationId, r.user.id, r.validated.params.id, action)
}));
route('post', '/orders/:id/returns', 'sales.manage', schemas.returnSchema, async r => ({
  data: await service.createReturn(r.organizationId, r.user.id, r.validated.params.id, r.validated.body)
}), 201);
route('post', '/orders/:id/payments', 'sales.manage', schemas.paymentSchema, async r => ({
  data: await service.createPayment(r.organizationId, r.user.id, r.validated.params.id, r.validated.body)
}), 201);
route('get', '/reports', 'sales.read', schemas.reportSchema, async r => ({
  data: await service.report(r.organizationId, r.validated.query)
}));
