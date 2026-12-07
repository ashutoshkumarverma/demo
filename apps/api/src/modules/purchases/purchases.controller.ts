import { Router } from 'express';
import { z } from 'zod';
import { sendSuccess } from '../../common/api-response.ts';
import { requireAuth, requirePermission, type AuthenticatedRequest } from '../auth/auth.guard.ts';
import { PurchasesService } from './purchases.service.ts';

const conditionGradeEnum = z.enum(['GRADE_A_MINT', 'GRADE_B_GOOD', 'GRADE_C_FAIR', 'GRADE_D_DAMAGED']);
const paymentMethodEnum = z.enum(['CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE', 'CREDIT_ADJUSTMENT']);
const imageSlotEnum = z.enum([
  'FRONT_SCREEN',
  'BACK_PANEL',
  'SIDES_FRAME',
  'IMEI_SCREEN',
  'DAMAGE_CLOSEUP',
  'ACCESSORIES_BOX',
]);

const deviceInputSchema = z.object({
  brandId: z.string().min(4),
  modelId: z.string().min(4),
  color: z.string().trim().max(40).optional(),
  serialNumber: z.string().trim().max(80).optional(),
  conditionGrade: conditionGradeEnum,
  functionalChecks: z.record(z.string(), z.boolean()).default({}),
  accessoriesIncluded: z.record(z.string(), z.boolean()).optional(),
  notes: z.string().trim().max(400).optional(),
  imei1: z.string().trim().min(10).max(20),
  imei2: z.string().trim().max(20).optional().or(z.literal('')).transform((v) => (v ? v : undefined)),
  agreedUnitPrice: z.coerce.number().min(0).max(1_000_000),
  itemRemarks: z.string().trim().max(300).optional(),
  imeiOverrideReason: z.string().trim().max(250).optional(),
  images: z
    .array(
      z.object({
        fileId: z.string().min(4),
        slot: imageSlotEnum.default('FRONT_SCREEN'),
      }),
    )
    .default([]),
});

const createPurchaseSchema = z.object({
  idempotencyKey: z.string().trim().min(8).max(120).optional(),
  sellerId: z.string().min(4),
  partyId: z.string().min(4).optional(),
  branchName: z.string().trim().max(80).optional(),
  paymentMethod: paymentMethodEnum.default('CASH'),
  paymentReference: z.string().trim().max(120).optional(),
  adjustmentAmount: z.coerce.number().min(-500_000).max(500_000).optional(),
  adjustmentReason: z.string().trim().max(250).optional(),
  remarks: z.string().trim().max(500).optional(),
  declarationConfirmed: z.boolean().optional(),
  termsAccepted: z.boolean().optional(),
  sellerReviewedCompleteText: z.boolean().optional(),
  acceptanceMode: z.string().trim().max(60).optional(),
  acceptedByName: z.string().trim().max(120).optional(),
  employeeConfirmationNote: z.string().trim().max(300).optional(),
  sellerSignatureBase64: z.string().optional(),
  sellerSignatureFileId: z.string().min(4).optional(),
  employeeSignatureBase64: z.string().optional(),
  submitMode: z.enum(['SAVE_DRAFT', 'SUBMIT']).default('SAVE_DRAFT'),
  devices: z.array(deviceInputSchema).min(1, 'At least one device is required.'),
});

const acceptAgreementSchema = z.object({
  acceptedByName: z.string().trim().min(2).max(120),
  sellerReviewedCompleteText: z.boolean(),
  acceptanceMode: z.string().trim().max(60).optional(),
  employeeConfirmationNote: z.string().trim().max(300).optional(),
  sellerSignatureBase64: z.string().optional(),
  employeeSignatureBase64: z.string().optional(),
});

const updateDraftSchema = z.object({
  paymentMethod: paymentMethodEnum.optional(),
  paymentReference: z.string().trim().max(120).optional(),
  adjustmentAmount: z.coerce.number().min(-500_000).max(500_000).optional(),
  adjustmentReason: z.string().trim().max(250).optional(),
  remarks: z.string().trim().max(500).optional(),
  declarationConfirmed: z.boolean().optional(),
  termsAccepted: z.boolean().optional(),
  acceptedByName: z.string().trim().max(120).optional(),
  itemPriceUpdates: z
    .array(
      z.object({
        itemId: z.string().min(4),
        agreedUnitPrice: z.coerce.number().min(0).max(1_000_000),
      }),
    )
    .optional(),
});

const statusActionSchema = z.object({
  action: z.enum(['SUBMIT', 'CONFIRM', 'APPROVE', 'REJECT', 'CANCEL', 'REOPEN_DRAFT']),
  reason: z.string().trim().max(300).optional(),
});

const correctionSchema = z.object({
  correctionReason: z.string().trim().min(5).max(400),
});

export function createPurchasesRouter(): Router {
  const router = Router();
  const service = new PurchasesService();

  router.get('/dashboard', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const summary = await service.getEmployeeDashboardSummary(req.authUser!);
      sendSuccess(req, res, summary);
    } catch (error) {
      next(error);
    }
  });

  router.get('/active-terms', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const terms = await service.getActiveTerms();
      sendSuccess(req, res, terms);
    } catch (error) {
      next(error);
    }
  });

  router.get('/', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const result = await service.listPurchases(req.query as Record<string, unknown>, req.authUser!);
      sendSuccess(req, res, result.items, { pagination: result.pagination });
    } catch (error) {
      next(error);
    }
  });

  router.post('/', requireAuth, requirePermission('purchases:create'), async (req: AuthenticatedRequest, res, next) => {
    try {
      const body = createPurchaseSchema.parse(req.body);
      const created = await service.createPurchase(body, req.authUser!, req.ip);
      sendSuccess(req, res, created, { statusCode: 201, message: `Purchase ${created.transactionNumber} saved.` });
    } catch (error) {
      next(error);
    }
  });

  router.get('/:id', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const detail = await service.getPurchaseById(String(req.params.id), req.authUser!);
      sendSuccess(req, res, detail);
    } catch (error) {
      next(error);
    }
  });

  router.patch('/:id', requireAuth, requirePermission('purchases:create'), async (req: AuthenticatedRequest, res, next) => {
    try {
      const body = updateDraftSchema.parse(req.body);
      const updated = await service.updateDraftPurchase(String(req.params.id), body, req.authUser!, req.ip);
      sendSuccess(req, res, updated, { message: 'Purchase draft updated.' });
    } catch (error) {
      next(error);
    }
  });

  router.post('/:id/status', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const body = statusActionSchema.parse(req.body);
      const updated = await service.changeStatus(String(req.params.id), body, req.authUser!, req.ip);
      sendSuccess(req, res, updated, { message: `Purchase status updated to ${updated.status}.` });
    } catch (error) {
      next(error);
    }
  });

  router.post('/:id/correct', requireAuth, requirePermission('purchases:void'), async (req: AuthenticatedRequest, res, next) => {
    try {
      const body = correctionSchema.parse(req.body);
      const replacement = await service.correctCompletedPurchase(String(req.params.id), body, req.authUser!, req.ip);
      sendSuccess(req, res, replacement, {
        statusCode: 201,
        message: `Original purchase voided; controlled correction draft ${replacement.transactionNumber} created.`,
      });
    } catch (error) {
      next(error);
    }
  });

  router.post('/:id/agreement/accept', requireAuth, requirePermission('purchases:create'), async (req: AuthenticatedRequest, res, next) => {
    try {
      const body = acceptAgreementSchema.parse(req.body);
      const updated = await service.acceptPurchaseAgreement(String(req.params.id), body, req.authUser!, req.ip);
      sendSuccess(req, res, updated, { message: 'Seller agreement acceptance and witness confirmation recorded.' });
    } catch (error) {
      next(error);
    }
  });

  router.post('/:id/receipts', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const receipt = await service.issueOrFetchReceipt(String(req.params.id), req.authUser!, req.ip);
      sendSuccess(req, res, receipt, { statusCode: 201, message: `Purchase receipt ${receipt.receiptNumber} ready.` });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
