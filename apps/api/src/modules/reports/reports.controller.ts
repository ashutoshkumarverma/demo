import { Router } from 'express';
import { sendSuccess } from '../../common/api-response.ts';
import { createRateLimiter } from '../../common/rate-limiter.ts';
import { requireAuth, requirePermission, type AuthenticatedRequest } from '../auth/auth.guard.ts';
import { ReportsService } from './reports.service.ts';

export function createReportsRouter(): Router {
  const router = Router();
  const reportsService = new ReportsService();
  const exportRateLimit = createRateLimiter({ windowMs: 60_000, maxRequests: 120, keyPrefix: 'reports_export' });

  router.get('/summary', requireAuth, requirePermission('reports:read'), async (req: AuthenticatedRequest, res, next) => {
    try {
      const summary = await reportsService.computeDashboardSummary(req.authUser!);
      sendSuccess(req, res, summary);
    } catch (error) {
      next(error);
    }
  });

  router.get('/filters', requireAuth, requirePermission('reports:read'), async (req: AuthenticatedRequest, res, next) => {
    try {
      const options = await reportsService.getFilterOptions(req.authUser!);
      sendSuccess(req, res, options);
    } catch (error) {
      next(error);
    }
  });

  router.get('/analytics', requireAuth, requirePermission('reports:read'), async (req: AuthenticatedRequest, res, next) => {
    try {
      const analytics = await reportsService.getAnalytics(req.query as Record<string, unknown>, req.authUser!);
      sendSuccess(req, res, analytics);
    } catch (error) {
      next(error);
    }
  });

  router.get('/daily', requireAuth, requirePermission('reports:read'), async (req: AuthenticatedRequest, res, next) => {
    try {
      const result = await reportsService.getDailyReport(req.query as Record<string, unknown>, req.authUser!);
      sendSuccess(req, res, result);
    } catch (error) {
      next(error);
    }
  });

  router.get('/parties', requireAuth, requirePermission('reports:read'), async (req: AuthenticatedRequest, res, next) => {
    try {
      const result = await reportsService.getPartyReport(req.query as Record<string, unknown>, req.authUser!);
      sendSuccess(req, res, result);
    } catch (error) {
      next(error);
    }
  });

  router.get('/brands', requireAuth, requirePermission('reports:read'), async (req: AuthenticatedRequest, res, next) => {
    try {
      const result = await reportsService.getBrandReport(req.query as Record<string, unknown>, req.authUser!);
      sendSuccess(req, res, result);
    } catch (error) {
      next(error);
    }
  });

  router.get('/employees', requireAuth, requirePermission('reports:read'), async (req: AuthenticatedRequest, res, next) => {
    try {
      const result = await reportsService.getEmployeeReport(req.query as Record<string, unknown>, req.authUser!);
      sendSuccess(req, res, result);
    } catch (error) {
      next(error);
    }
  });

  router.get('/imeis', requireAuth, requirePermission('reports:read'), async (req: AuthenticatedRequest, res, next) => {
    try {
      const result = await reportsService.getImeiReport(req.query as Record<string, unknown>, req.authUser!);
      sendSuccess(req, res, result.items, { pagination: result.pagination });
    } catch (error) {
      next(error);
    }
  });

  router.get(
    '/export',
    requireAuth,
    requirePermission('reports:read'),
    exportRateLimit,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const exportType = typeof req.query.type === 'string' && req.query.type.trim() ? req.query.type.trim() : 'purchases';
        const format = typeof req.query.format === 'string' && req.query.format.trim() ? req.query.format.trim().toLowerCase() : 'csv';

        const exported = await reportsService.exportReport(
          exportType,
          format,
          req.query as Record<string, unknown>,
          req.authUser!,
          req.ip,
        );

        res.setHeader('Content-Type', exported.contentType);
        res.setHeader('Content-Disposition', `attachment; filename="${exported.fileName}"`);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.send(exported.body);
      } catch (error) {
        next(error);
      }
    },
  );

  return router;
}
