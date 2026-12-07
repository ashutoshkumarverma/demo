import express, { Router } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import { z } from 'zod';
import { API_PREFIX } from '@masq/api-contracts';
import { loadEnvironment } from '../../../infrastructure/env/env.schema.ts';
import { attachRequestContext, globalErrorHandler, sendSuccess, type RequestWithContext } from './common/api-response.ts';
import { SystemService } from './health/health.controller.ts';
import { createAuditRouter } from './modules/audit/audit.service.ts';
import { createAuthRouter } from './modules/auth/auth.controller.ts';
import { createChallansRouter } from './modules/challans/challans.controller.ts';
import {
  createDevicesRouter,
  createNotificationsRouter,
  createPartiesRouter,
  createSettingsRouter,
} from './modules/core/core.controllers.ts';
import { createDocumentsRouter } from './modules/documents/documents.controller.ts';
import { createPurchasesRouter } from './modules/purchases/purchases.controller.ts';
import { createReceiptsRouter } from './modules/receipts/receipts.controller.ts';
import { createReportsRouter } from './modules/reports/reports.controller.ts';
import { createPermissionsRouter, createRolesRouter } from './modules/roles/roles.controller.ts';
import { createSellersRouter } from './modules/sellers/sellers.controller.ts';
import { createTermsRouter } from './modules/terms/terms.controller.ts';
import { createUsersRouter } from './modules/users/users.controller.ts';
import { openApiSpec } from './swagger/openapi.ts';

const imeiValidateBodySchema = z.object({
  imeiNumber: z.string().trim().min(1, 'IMEI number is required'),
});

export function createApiRouter() {
  const env = loadEnvironment();
  const rootRouter = Router();
  const v1Router = Router();
  const systemService = new SystemService();

  rootRouter.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
    }),
  );
  rootRouter.use(
    cors({
      origin: env.NODE_ENV === 'production' ? [env.APP_URL] : true,
      credentials: true,
    }),
  );
  rootRouter.use(express.json({ limit: '10mb' }));
  rootRouter.use(attachRequestContext);

  rootRouter.get('/api/health', async (req: RequestWithContext, res, next) => {
    try {
      const snapshot = await systemService.getHealthSnapshot();
      sendSuccess(req, res, snapshot);
    } catch (error) {
      next(error);
    }
  });

  rootRouter.get('/api/openapi.json', (_req, res) => {
    res.json(openApiSpec);
  });

  rootRouter.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));

  v1Router.get('/system/status', async (req: RequestWithContext, res, next) => {
    try {
      const snapshot = await systemService.getHealthSnapshot();
      sendSuccess(req, res, snapshot);
    } catch (error) {
      next(error);
    }
  });

  v1Router.get('/catalog/brands', async (req: RequestWithContext, res, next) => {
    try {
      const brands = await systemService.listActiveBrands();
      sendSuccess(req, res, brands);
    } catch (error) {
      next(error);
    }
  });

  v1Router.post('/imei/validate', async (req: RequestWithContext, res, next) => {
    try {
      const parsed = imeiValidateBodySchema.parse(req.body);
      const result = await systemService.validateAndCheckImei(parsed.imeiNumber);
      sendSuccess(req, res, result);
    } catch (error) {
      next(error);
    }
  });

  v1Router.use('/auth', createAuthRouter());
  v1Router.use('/users', createUsersRouter());
  v1Router.use('/roles', createRolesRouter());
  v1Router.use('/permissions', createPermissionsRouter());
  v1Router.use('/sellers', createSellersRouter());
  v1Router.use('/parties', createPartiesRouter());
  v1Router.use('/devices', createDevicesRouter());
  v1Router.use('/purchases', createPurchasesRouter());
  v1Router.use('/terms', createTermsRouter());
  v1Router.use('/receipts', createReceiptsRouter());
  v1Router.use('/challans', createChallansRouter());
  v1Router.use('/documents', createDocumentsRouter());
  v1Router.use('/reports', createReportsRouter());
  v1Router.use('/settings', createSettingsRouter());
  v1Router.use('/audit-logs', createAuditRouter());
  v1Router.use('/notifications', createNotificationsRouter());

  rootRouter.use(API_PREFIX, v1Router);
  rootRouter.use('/api', globalErrorHandler);

  return rootRouter;
}
