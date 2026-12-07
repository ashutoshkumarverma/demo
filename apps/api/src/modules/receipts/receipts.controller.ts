import { Router } from 'express';
import { sendSuccess } from '../../common/api-response.ts';
import { requireAuth, type AuthenticatedRequest } from '../auth/auth.guard.ts';
import { ReceiptsService } from './receipts.service.ts';

export function createReceiptsRouter(): Router {
  const router = Router();
  const service = new ReceiptsService();

  router.get('/', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const result = await service.listReceipts(req.query as Record<string, unknown>, req.authUser!);
      sendSuccess(req, res, result.items, { pagination: result.pagination });
    } catch (error) {
      next(error);
    }
  });

  router.get('/verify', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const ref = typeof req.query.ref === 'string' ? req.query.ref : '';
      const result = await service.verifyByReference(ref, req.authUser!);
      sendSuccess(req, res, result);
    } catch (error) {
      next(error);
    }
  });

  router.post('/:id/reprint', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const updated = await service.recordReprint(String(req.params.id), req.authUser!, req.ip);
      sendSuccess(req, res, updated, { message: `Receipt ${updated.receiptNumber} reprint logged.` });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
