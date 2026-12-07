import { Router } from 'express';
import { z } from 'zod';
import { sendSuccess } from '../../common/api-response.ts';
import { requireAuth, type AuthenticatedRequest } from '../auth/auth.guard.ts';
import { ChallansService } from './challans.service.ts';

const purposeEnum = z.enum([
  'DEALER_PICKUP',
  'INTER_STATE_INWARD_COURIER',
  'BRANCH_TRANSFER',
  'WAREHOUSE_INWARD',
  'REPAIR_TRANSIT',
  'RETURN_DISPATCH',
]);

const createChallanSchema = z.object({
  purchaseId: z.string().min(4).optional(),
  partyId: z.string().min(4).optional(),
  templateId: z.string().min(4).optional(),
  documentType: z.string().trim().min(2).max(60).optional(),
  purpose: purposeEnum.default('INTER_STATE_INWARD_COURIER'),
  challanDate: z.string().trim().optional(),
  purchaseReference: z.string().trim().max(80).optional(),
  shipmentReference: z.string().trim().max(80).optional(),
  dispatchingPartyName: z.string().trim().min(2).max(160),
  fromLocation: z.string().trim().min(4).max(300),
  receivingPartyName: z.string().trim().min(2).max(160),
  toLocation: z.string().trim().min(4).max(300),
  destinationConfirmed: z.boolean(),
  transportMode: z.string().trim().min(2).max(60).default('COURIER'),
  courierName: z.string().trim().max(120).optional(),
  trackingReference: z.string().trim().max(120).optional(),
  handlerName: z.string().trim().min(2).max(120),
  handlerPhone: z.string().trim().max(30).optional(),
  vehicleNumber: z.string().trim().max(40).optional(),
  remarks: z.string().trim().max(500).optional(),
  dispatchImmediately: z.boolean().optional(),
  customFields: z.record(z.string(), z.string()).optional(),
  items: z
    .array(
      z.object({
        deviceId: z.string().min(4),
        quantity: z.coerce.number().int().min(1).max(1000).default(1),
        declaredValue: z.coerce.number().min(0).max(10_000_000).optional().nullable(),
        notes: z.string().trim().max(240).optional(),
      }),
    )
    .min(1, 'At least one device must be selected for the delivery challan.'),
});

const statusActionSchema = z.object({
  action: z.enum(['DISPATCH', 'MARK_RECEIVED', 'CANCEL']),
  reason: z.string().trim().max(300).optional(),
  courierName: z.string().trim().max(120).optional(),
  trackingReference: z.string().trim().max(120).optional(),
});

export function createChallansRouter(): Router {
  const router = Router();
  const service = new ChallansService();

  router.get('/', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const result = await service.listChallans(req.query as Record<string, unknown>, req.authUser!);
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

  router.post('/', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const body = createChallanSchema.parse(req.body);
      const created = await service.createChallan(body, req.authUser!, req.ip);
      sendSuccess(req, res, created, {
        statusCode: 201,
        message: `Delivery Challan ${created.challanNumber} generated.`,
      });
    } catch (error) {
      next(error);
    }
  });

  router.get('/:id', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const detail = await service.getChallanById(String(req.params.id), req.authUser!);
      sendSuccess(req, res, detail);
    } catch (error) {
      next(error);
    }
  });

  router.post('/:id/status', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const body = statusActionSchema.parse(req.body);
      const updated = await service.updateStatus(String(req.params.id), body, req.authUser!, req.ip);
      sendSuccess(req, res, updated, { message: `Challan ${updated.challanNumber} updated to ${updated.status}.` });
    } catch (error) {
      next(error);
    }
  });

  router.post('/:id/reprint', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const updated = await service.recordReprint(String(req.params.id), req.authUser!, req.ip);
      sendSuccess(req, res, updated, { message: `Challan ${updated.challanNumber} reprint logged.` });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
