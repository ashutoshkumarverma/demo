import { Router } from 'express';
import { z } from 'zod';
import { sendSuccess } from '../../common/api-response.ts';
import { requireAuth, requirePermission, type AuthenticatedRequest } from '../auth/auth.guard.ts';
import { TermsService } from './terms.service.ts';

const createTermsSchema = z.object({
  versionCode: z.string().trim().min(2).max(40),
  title: z.string().trim().min(4).max(200),
  content: z.string().trim().min(20).max(25000),
  requiresSellerSignature: z.boolean().default(false),
  publishImmediately: z.boolean().default(false),
  activateImmediately: z.boolean().default(false),
});

const updateTermsSchema = z.object({
  title: z.string().trim().min(4).max(200).optional(),
  content: z.string().trim().min(20).max(25000).optional(),
  requiresSellerSignature: z.boolean().optional(),
});

const publishTermsSchema = z.object({
  activateImmediately: z.boolean().default(true),
});

export function createTermsRouter(): Router {
  const router = Router();
  const service = new TermsService();

  router.get('/active', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const active = await service.getActiveTerms();
      sendSuccess(req, res, active);
    } catch (error) {
      next(error);
    }
  });

  router.get('/acceptances', requireAuth, requirePermission('settings:read'), async (req: AuthenticatedRequest, res, next) => {
    try {
      const result = await service.listAcceptances(req.query as Record<string, unknown>);
      sendSuccess(req, res, result.items, { pagination: result.pagination });
    } catch (error) {
      next(error);
    }
  });

  router.get('/', requireAuth, requirePermission('settings:read'), async (req: AuthenticatedRequest, res, next) => {
    try {
      const versions = await service.listVersions(req.query as Record<string, unknown>);
      sendSuccess(req, res, versions);
    } catch (error) {
      next(error);
    }
  });

  router.post('/', requireAuth, requirePermission('settings:manage'), async (req: AuthenticatedRequest, res, next) => {
    try {
      const body = createTermsSchema.parse(req.body);
      const created = await service.createVersion(body, req.authUser!, req.ip);
      sendSuccess(req, res, created, {
        statusCode: 201,
        message: `Terms version ${created.versionCode} (${created.status}) created.`,
      });
    } catch (error) {
      next(error);
    }
  });

  router.patch('/:id', requireAuth, requirePermission('settings:manage'), async (req: AuthenticatedRequest, res, next) => {
    try {
      const body = updateTermsSchema.parse(req.body);
      const updated = await service.updateDraftVersion(String(req.params.id), body, req.authUser!, req.ip);
      sendSuccess(req, res, updated, { message: `Draft terms version ${updated.versionCode} updated.` });
    } catch (error) {
      next(error);
    }
  });

  router.post('/:id/publish', requireAuth, requirePermission('settings:manage'), async (req: AuthenticatedRequest, res, next) => {
    try {
      const body = publishTermsSchema.parse(req.body ?? {});
      const published = await service.publishVersion(String(req.params.id), body.activateImmediately, req.authUser!, req.ip);
      sendSuccess(req, res, published, { message: `Terms version ${published.versionCode} published.` });
    } catch (error) {
      next(error);
    }
  });

  router.post('/:id/activate', requireAuth, requirePermission('settings:manage'), async (req: AuthenticatedRequest, res, next) => {
    try {
      const updated = await service.setVersionActiveState(String(req.params.id), true, req.authUser!, req.ip);
      sendSuccess(req, res, updated, { message: `Terms version ${updated.versionCode} activated.` });
    } catch (error) {
      next(error);
    }
  });

  router.post('/:id/deactivate', requireAuth, requirePermission('settings:manage'), async (req: AuthenticatedRequest, res, next) => {
    try {
      const updated = await service.setVersionActiveState(String(req.params.id), false, req.authUser!, req.ip);
      sendSuccess(req, res, updated, { message: `Terms version ${updated.versionCode} deactivated.` });
    } catch (error) {
      next(error);
    }
  });

  router.get('/:id/acceptances', requireAuth, requirePermission('settings:read'), async (req: AuthenticatedRequest, res, next) => {
    try {
      const result = await service.listAcceptances(req.query as Record<string, unknown>, String(req.params.id));
      sendSuccess(req, res, result.items, { pagination: result.pagination });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
