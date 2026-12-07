import { Router } from 'express';
import { z } from 'zod';
import { sendSuccess } from '../../common/api-response.ts';
import { requireAuth, requirePermission, type AuthenticatedRequest } from '../auth/auth.guard.ts';
import { getKycProviderStatusSnapshot } from './kyc-provider.adapter.ts';
import { SellersService } from './sellers.service.ts';

const sellerTypeEnum = z.enum(['INDIVIDUAL', 'DEALER', 'BUSINESS', 'OTHER_AUTHORISED']);
const addressTypeEnum = z.enum(['RESIDENTIAL', 'BUSINESS', 'PICKUP', 'BILLING']);
const paymentMethodEnum = z.enum(['CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE', 'CREDIT_ADJUSTMENT']);
const kycProviderEnum = z.enum([
  'SANDBOX_TEST_ADAPTER',
  'OFFICIALLY_ACCEPTED_ALT_ID',
  'DIGILOCKER',
  'APPROVED_KYC_PARTNER',
]);

const createSellerSchema = z.object({
  sellerType: sellerTypeEnum,
  classificationNotes: z.string().trim().max(300).optional(),
  fullName: z.string().trim().min(2).max(120),
  businessName: z.string().trim().max(150).optional(),
  primaryPhone: z.string().trim().min(6).max(24),
  secondaryPhone: z.string().trim().max(24).optional(),
  email: z.string().trim().email().optional().or(z.literal('')).transform((v) => (v ? v : undefined)),
  payoutMethod: paymentMethodEnum.optional(),
  payoutAccountMasked: z.string().trim().max(60).optional(),
  confirmNamePinDuplicate: z.boolean().optional(),
  address: z.object({
    addressType: addressTypeEnum.optional(),
    line1: z.string().trim().min(3).max(200),
    line2: z.string().trim().max(200).optional(),
    city: z.string().trim().min(2).max(80),
    state: z.string().trim().min(2).max(80),
    postalCode: z.string().trim().regex(/^[0-9]{6}$/, 'PIN code must be 6 digits'),
    country: z.string().trim().min(2).max(60).optional(),
  }),
});

const updateSellerSchema = z.object({
  sellerType: sellerTypeEnum.optional(),
  classificationNotes: z.string().trim().max(300).optional(),
  fullName: z.string().trim().min(2).max(120).optional(),
  businessName: z.string().trim().max(150).optional(),
  primaryPhone: z.string().trim().min(6).max(24).optional(),
  secondaryPhone: z.string().trim().max(24).optional(),
  email: z.string().trim().email().optional().or(z.literal('')).transform((v) => (v === '' ? undefined : v)),
  status: z.enum(['ACTIVE', 'BLOCKED', 'ARCHIVED']).optional(),
  blockReason: z.string().trim().max(250).optional(),
  editReason: z.string().trim().min(3).max(250).default('Profile detail update'),
  address: z
    .object({
      line1: z.string().trim().min(3).max(200).optional(),
      line2: z.string().trim().max(200).optional(),
      city: z.string().trim().min(2).max(80).optional(),
      state: z.string().trim().min(2).max(80).optional(),
      postalCode: z.string().trim().regex(/^[0-9]{6}$/, 'PIN code must be 6 digits').optional(),
      country: z.string().trim().min(2).max(60).optional(),
    })
    .optional(),
});

const consentSchema = z.object({
  purpose: z.string().trim().min(4).max(160),
  consentText: z.string().trim().min(10).max(1500),
  consentAccepted: z.boolean(),
  capturedDevice: z.string().trim().max(120).optional(),
});

const initiateVerificationSchema = z.object({
  consentId: z.string().min(5),
  provider: kycProviderEnum.optional(),
  documentType: z.string().trim().min(2).max(80),
  maskedLastFour: z.string().trim().min(4).max(16),
  requestedOutcome: z.enum(['PENDING', 'MANUAL_REVIEW_REQUIRED']).optional(),
});

const completeVerificationSchema = z.object({
  mode: z.enum(['provider_callback', 'admin_review']),
  outcome: z.enum(['VERIFIED', 'FAILED', 'EXPIRED', 'MANUAL_REVIEW_REQUIRED']),
  reviewerNotes: z.string().trim().max(400).optional(),
  rejectionReason: z.string().trim().max(400).optional(),
});

export function createSellersRouter(): Router {
  const router = Router();
  const service = new SellersService();

  router.get('/kyc-providers/status', requireAuth, requirePermission('sellers:read'), (req: AuthenticatedRequest, res) => {
    sendSuccess(req, res, getKycProviderStatusSnapshot());
  });

  router.get('/check-duplicate', requireAuth, requirePermission('sellers:read'), async (req: AuthenticatedRequest, res, next) => {
    try {
      const result = await service.checkDuplicateSeller({
        primaryPhone: typeof req.query.primaryPhone === 'string' ? req.query.primaryPhone : undefined,
        fullName: typeof req.query.fullName === 'string' ? req.query.fullName : undefined,
        postalCode: typeof req.query.postalCode === 'string' ? req.query.postalCode : undefined,
      });
      sendSuccess(req, res, result);
    } catch (error) {
      next(error);
    }
  });

  router.post('/retention/enforce', requireAuth, requirePermission('settings:manage'), async (req: AuthenticatedRequest, res, next) => {
    try {
      const result = await service.enforceRetentionPolicy(req.authUser!, req.ip);
      sendSuccess(req, res, result, { message: 'KYC retention policy check completed.' });
    } catch (error) {
      next(error);
    }
  });

  router.get('/verifications', requireAuth, requirePermission('sellers:read'), async (req: AuthenticatedRequest, res, next) => {
    try {
      const result = await service.listVerificationsQueue(req.query as Record<string, unknown>, req.authUser!);
      sendSuccess(req, res, result.items, { pagination: result.pagination });
    } catch (error) {
      next(error);
    }
  });

  router.get('/', requireAuth, requirePermission('sellers:read'), async (req: AuthenticatedRequest, res, next) => {
    try {
      const result = await service.listSellers(req.query as Record<string, unknown>, req.authUser!);
      sendSuccess(req, res, result.items, { pagination: result.pagination });
    } catch (error) {
      next(error);
    }
  });

  router.post('/', requireAuth, requirePermission('sellers:write'), async (req: AuthenticatedRequest, res, next) => {
    try {
      const body = createSellerSchema.parse(req.body);
      const created = await service.registerSeller(body, req.authUser!, req.ip);
      sendSuccess(req, res, created, { statusCode: 201, message: 'Seller registered successfully.' });
    } catch (error) {
      next(error);
    }
  });

  router.get('/:id', requireAuth, requirePermission('sellers:read'), async (req: AuthenticatedRequest, res, next) => {
    try {
      const detail = await service.getSellerById(String(req.params.id), req.authUser!);
      sendSuccess(req, res, detail);
    } catch (error) {
      next(error);
    }
  });

  router.patch('/:id', requireAuth, requirePermission('sellers:write'), async (req: AuthenticatedRequest, res, next) => {
    try {
      const body = updateSellerSchema.parse(req.body);
      const updated = await service.updateSeller(String(req.params.id), body, req.authUser!, req.ip);
      sendSuccess(req, res, updated, { message: 'Seller record updated.' });
    } catch (error) {
      next(error);
    }
  });

  router.get('/:id/purchases', requireAuth, requirePermission('sellers:read'), async (req: AuthenticatedRequest, res, next) => {
    try {
      const history = await service.getSellerPurchaseHistory(String(req.params.id), req.authUser!);
      sendSuccess(req, res, history);
    } catch (error) {
      next(error);
    }
  });

  router.get('/:id/verifications', requireAuth, requirePermission('sellers:read'), async (req: AuthenticatedRequest, res, next) => {
    try {
      const detail = await service.getSellerById(String(req.params.id), req.authUser!);
      sendSuccess(req, res, {
        sellerId: detail.id,
        sellerCode: detail.sellerCode,
        latestVerificationStatus: detail.latestVerificationStatus,
        sensitiveAccessGranted: detail.sensitiveAccessGranted,
        verifications: detail.verifications,
        consents: detail.consents,
      });
    } catch (error) {
      next(error);
    }
  });

  router.post('/:id/verifications/consent', requireAuth, requirePermission('kyc:capture'), async (req: AuthenticatedRequest, res, next) => {
    try {
      const body = consentSchema.parse(req.body);
      const consent = await service.recordConsent(String(req.params.id), body, req.authUser!, req.ip);
      sendSuccess(req, res, consent, { statusCode: 201, message: 'Verification consent recorded.' });
    } catch (error) {
      next(error);
    }
  });

  router.post('/:id/verifications/initiate', requireAuth, requirePermission('kyc:capture'), async (req: AuthenticatedRequest, res, next) => {
    try {
      const body = initiateVerificationSchema.parse(req.body);
      const verification = await service.initiateVerification(String(req.params.id), body, req.authUser!, req.ip);
      sendSuccess(req, res, verification, { statusCode: 201, message: 'KYC verification initiated.' });
    } catch (error) {
      next(error);
    }
  });

  router.post(
    '/:id/verifications/:verifId/complete',
    requireAuth,
    requirePermission('kyc:capture'),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const body = completeVerificationSchema.parse(req.body);
        const updated = await service.completeOrReviewVerification(
          String(req.params.id),
          String(req.params.verifId),
          body,
          req.authUser!,
          req.ip,
        );
        sendSuccess(req, res, updated, { message: `Verification marked ${updated.status}.` });
      } catch (error) {
        next(error);
      }
    },
  );

  return router;
}
