import { Router } from 'express';
import { getPrismaClient } from '../../prisma/prisma.service.ts';
import { sendSuccess, type RequestWithContext } from '../../common/api-response.ts';
import { buildPaginationMeta, parseDateRange, parseListQuery } from '../../common/pagination.ts';
import { requireAuth, requirePermission } from '../auth/auth.guard.ts';

export interface AuditInput {
  actorUserId?: string | null;
  actorRole?: string | null;
  action: string;
  entityType: string;
  entityId: string;
  before?: unknown;
  after?: unknown;
  reason?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export async function recordAudit(input: AuditInput): Promise<void> {
  const prisma = getPrismaClient();
  await prisma.auditLog.create({
    data: {
      actorUserId: input.actorUserId ?? null,
      actorRole: input.actorRole ?? null,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      beforeJson: input.before !== undefined ? JSON.stringify(input.before) : null,
      afterJson: input.after !== undefined ? JSON.stringify(input.after) : null,
      reason: input.reason ?? null,
      ipAddress: input.ipAddress ?? null,
      userAgent: input.userAgent ?? null,
    },
  });
}

export function createAuditRouter(): Router {
  const router = Router();

  router.get(
    '/',
    requireAuth,
    requirePermission('audit:read'),
    async (req: RequestWithContext, res, next) => {
      try {
        const prisma = getPrismaClient();
        const { page, limit, skip, sortBy, sortOrder, search } = parseListQuery(
          req.query as Record<string, unknown>,
          ['createdAt', 'action', 'entityType'],
        );

        const entityType = typeof req.query.entityType === 'string' && req.query.entityType ? req.query.entityType : undefined;
        const action = typeof req.query.action === 'string' && req.query.action ? req.query.action : undefined;
        const dateRange = parseDateRange(req.query as Record<string, unknown>);

        const where = {
          ...(entityType ? { entityType } : {}),
          ...(action ? { action } : {}),
          ...(dateRange ? { createdAt: dateRange } : {}),
          ...(search
            ? {
                OR: [
                  { action: { contains: search } },
                  { entityType: { contains: search } },
                  { entityId: { contains: search } },
                  { reason: { contains: search } },
                  { actor: { fullName: { contains: search } } },
                  { actor: { employeeCode: { contains: search } } },
                ],
              }
            : {}),
        };

        const [items, total] = await Promise.all([
          prisma.auditLog.findMany({
            where,
            skip,
            take: limit,
            orderBy: { [sortBy]: sortOrder },
            include: {
              actor: { select: { id: true, fullName: true, employeeCode: true, email: true } },
            },
          }),
          prisma.auditLog.count({ where }),
        ]);

        sendSuccess(req, res, items, { pagination: buildPaginationMeta(page, limit, total) });
      } catch (error) {
        next(error);
      }
    },
  );

  return router;
}
