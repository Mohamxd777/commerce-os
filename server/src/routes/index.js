import { Router } from 'express';
import { query } from '../config/database.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { authRouter } from './authRoutes.js';
import { brandRouter, categoryRouter, productRouter, skuRouter } from './catalogRoutes.js';
import { purchasingRouter } from './purchasingRoutes.js';
import { inventoryRouter } from './inventoryRoutes.js';
import { researchRouter } from './researchRoutes.js';
import { imageRouter } from './imageRoutes.js';
import { salesRouter } from './salesRoutes.js';

export const apiRouter = Router();

apiRouter.get('/health', (_request, response) => {
  response.json({
    data: {
      service: 'commerce-os-api',
      status: 'ok',
      timestamp: new Date().toISOString(),
    },
  });
});

apiRouter.get(
  '/health/database',
  asyncHandler(async (_request, response) => {
    await query('SELECT 1');
    response.json({
      data: {
        database: 'postgresql',
        status: 'ok',
        timestamp: new Date().toISOString(),
      },
    });
  }),
);

apiRouter.use('/auth', authRouter);
apiRouter.use('/brands', brandRouter);
apiRouter.use('/categories', categoryRouter);
apiRouter.use('/products', productRouter);
apiRouter.use('/skus', skuRouter);
apiRouter.use(purchasingRouter);
apiRouter.use(inventoryRouter);
apiRouter.use(researchRouter);
apiRouter.use(imageRouter);
apiRouter.use(salesRouter);
