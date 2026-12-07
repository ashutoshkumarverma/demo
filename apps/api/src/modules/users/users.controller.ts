import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { z } from 'zod';
import { AppHttpError, sendSuccess } from '../../common/api-response.ts';
import { buildPaginationMeta, parseDateRange, parseListQuery } from '../../common/pagination.ts';
import { normalizePhoneNumber, sanitizeText } from '../../common/sanitize.ts';
import { getPrismaClient } from '../../prisma/prisma.service.ts';
import { recordAudit } from '../audit/audit.service.ts';
import { requireAuth, requirePermission, type AuthenticatedRequest } from '../auth/auth.guard.ts';

const passwordPolicy = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128)
  .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
  .regex(/[a-z]/, 'Password must contain at least one lowercase letter')
  .regex(/[0-9]/, 'Password must contain at least one digit');

const updateUserSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  branchName: z.string().trim().min(2).max(80).optional(),
  maxPurchaseLimit: z.coerce.number().min(0).max(10_000_000).optional(),
});

const createUserSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email(),
  phone: z.string().trim().min(6).max(24),
  password: passwordPolicy,
  branchName: z.string().trim().min(2).max(80).default('Head Office'),
  maxPurchaseLimit: z.coerce.number().min(0).max(10_000_000).default(50000),
  roleCodes: z.array(z.string().min(2)).min(1),
});

const updateStatusSchema = z.object({
  status: z.enum(['PENDING_APPROVAL', 'ACTIVE', 'SUSPENDED', 'DEACTIVATED']),
  reason: z.string().trim().max(250).optional(),
});

const assignRolesSchema = z.object({
  roleCodes: z.array(z.string().min(2)).min(1),
});

export function createUsersRouter(): Router {
  const router = Router();

  router.get(
    '/',
    requireAuth,
    requirePermission('employees:read'),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const prisma = getPrismaClient();
        const { page, limit, skip, sortBy, sortOrder, search } = parseListQuery(
          req.query as Record<string, unknown>,
          ['createdAt', 'fullName', 'employeeCode', 'status', 'maxPurchaseLimit'],
        );

        const statusFilter = typeof req.query.status === 'string' && req.query.status ? req.query.status : undefined;
        const roleFilter = typeof req.query.roleCode === 'string' && req.query.roleCode ? req.query.roleCode : undefined;
        const dateRange = parseDateRange(req.query as Record<string, unknown>);
        const where = {
          deletedAt: null,
          ...(statusFilter ? { status: statusFilter as never } : {}),
          ...(roleFilter ? { userRoles: { some: { role: { code: roleFilter } } } } : {}),
          ...(dateRange ? { createdAt: dateRange } : {}),
          ...(search
            ? {
                OR: [
                  { fullName: { contains: search } },
                  { email: { contains: search } },
                  { phone: { contains: search } },
                  { employeeCode: { contains: search } },
                  { branchName: { contains: search } },
                ],
              }
            : {}),
        };

        const [users, total] = await Promise.all([
          prisma.user.findMany({
            where,
            skip,
            take: limit,
            orderBy: { [sortBy]: sortOrder },
            select: {
              id: true,
              employeeCode: true,
              fullName: true,
              email: true,
              phone: true,
              branchName: true,
              maxPurchaseLimit: true,
              status: true,
              lastLoginAt: true,
              createdAt: true,
              userRoles: { include: { role: { select: { code: true, name: true } } } },
            },
          }),
          prisma.user.count({ where }),
        ]);

        const formatted = users.map((u) => ({
          ...u,
          maxPurchaseLimit: u.maxPurchaseLimit.toFixed(2),
          roles: u.userRoles.map((ur) => ur.role),
        }));

        sendSuccess(req, res, formatted, { pagination: buildPaginationMeta(page, limit, total) });
      } catch (error) {
        next(error);
      }
    },
  );

  router.post(
    '/',
    requireAuth,
    requirePermission('employees:manage'),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const body = createUserSchema.parse(req.body);
        const prisma = getPrismaClient();

        if (body.roleCodes.includes('SUPER_ADMIN') && !req.authUser!.roles.includes('SUPER_ADMIN')) {
          throw new AppHttpError(403, 'FORBIDDEN', 'Only Super Admin can assign SUPER_ADMIN role.');
        }

        const roles = await prisma.role.findMany({ where: { code: { in: body.roleCodes }, deletedAt: null } });
        if (roles.length !== body.roleCodes.length) {
          throw new AppHttpError(400, 'INVALID_ROLE', 'One or more specified roles do not exist.');
        }

        const normalizedEmail = sanitizeText(body.email).toLowerCase();
        const normalizedPhone = normalizePhoneNumber(body.phone);
        const dupUser = await prisma.user.findFirst({
          where: { OR: [{ email: normalizedEmail }, { phone: normalizedPhone }] },
        });
        if (dupUser) {
          throw new AppHttpError(409, 'USER_ALREADY_EXISTS', 'An employee account with this email or mobile number already exists.');
        }

        const passwordHash = await bcrypt.hash(body.password, 12);
        const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
        const created = await prisma.$transaction(async (tx) => {
          const user = await tx.user.create({
            data: {
              employeeCode: `MQT-EMP-${suffix}`,
              fullName: sanitizeText(body.fullName),
              email: normalizedEmail,
              phone: normalizedPhone,
              passwordHash,
              branchName: sanitizeText(body.branchName),
              maxPurchaseLimit: body.maxPurchaseLimit.toFixed(2),
              status: 'ACTIVE',
            },
          });
          for (const role of roles) {
            await tx.userRole.create({
              data: { userId: user.id, roleId: role.id, assignedByUserId: req.authUser!.id },
            });
          }
          return user;
        });

        await recordAudit({
          actorUserId: req.authUser!.id,
          actorRole: req.authUser!.roles[0],
          action: 'USER_CREATED',
          entityType: 'User',
          entityId: created.id,
          after: { email: created.email, roles: body.roleCodes },
          ipAddress: req.ip,
        });

        sendSuccess(
          req,
          res,
          { id: created.id, employeeCode: created.employeeCode, email: created.email, status: created.status },
          { statusCode: 201, message: 'Staff account created.' },
        );
      } catch (error) {
        next(error);
      }
    },
  );

  router.patch(
    '/:id/status',
    requireAuth,
    requirePermission('employees:manage'),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const body = updateStatusSchema.parse(req.body);
        const prisma = getPrismaClient();
        const targetId = String(req.params.id);

        const existing = await prisma.user.findUnique({ where: { id: targetId } });
        if (!existing || existing.deletedAt) {
          throw new AppHttpError(404, 'USER_NOT_FOUND', 'Employee account not found.');
        }

        if (targetId === req.authUser!.id && body.status !== 'ACTIVE') {
          throw new AppHttpError(400, 'SELF_LOCK_PREVENTED', 'You cannot suspend or deactivate your own account.');
        }

        const shouldRevokeSessions = body.status !== 'ACTIVE';
        const updated = await prisma.$transaction(async (tx) => {
          const user = await tx.user.update({
            where: { id: targetId },
            data: {
              status: body.status,
              ...(shouldRevokeSessions ? { tokenVersion: { increment: 1 } } : {}),
            },
          });

          if (shouldRevokeSessions) {
            await tx.userSession.updateMany({
              where: { userId: targetId, revokedAt: null },
              data: { revokedAt: new Date(), revokedReason: `ACCOUNT_${body.status}` },
            });
          }
          return user;
        });

        await recordAudit({
          actorUserId: req.authUser!.id,
          actorRole: req.authUser!.roles[0],
          action: 'USER_STATUS_UPDATED',
          entityType: 'User',
          entityId: targetId,
          before: { status: existing.status },
          after: { status: updated.status },
          reason: body.reason,
          ipAddress: req.ip,
        });

        sendSuccess(req, res, { id: updated.id, status: updated.status }, { message: `Account marked ${updated.status}.` });
      } catch (error) {
        next(error);
      }
    },
  );

  router.patch(
    '/:id/roles',
    requireAuth,
    requirePermission('roles:manage'),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const body = assignRolesSchema.parse(req.body);
        const prisma = getPrismaClient();
        const targetId = String(req.params.id);

        const targetUser = await prisma.user.findUnique({
          where: { id: targetId },
          include: { userRoles: { include: { role: { select: { code: true } } } } },
        });
        if (!targetUser || targetUser.deletedAt) {
          throw new AppHttpError(404, 'USER_NOT_FOUND', 'Employee account not found.');
        }
        const targetIsSuperAdmin = targetUser.userRoles.some((ur) => ur.role.code === 'SUPER_ADMIN');
        if (targetIsSuperAdmin && !req.authUser!.roles.includes('SUPER_ADMIN')) {
          throw new AppHttpError(403, 'FORBIDDEN', 'Only Super Admin can modify a Super Admin account roles.');
        }

        if (body.roleCodes.includes('SUPER_ADMIN') && !req.authUser!.roles.includes('SUPER_ADMIN')) {
          throw new AppHttpError(403, 'FORBIDDEN', 'Only Super Admin can assign SUPER_ADMIN role.');
        }

        const roles = await prisma.role.findMany({ where: { code: { in: body.roleCodes }, deletedAt: null } });
        if (roles.length !== body.roleCodes.length) {
          throw new AppHttpError(400, 'INVALID_ROLE', 'Invalid role code supplied.');
        }

        await prisma.$transaction(async (tx) => {
          await tx.userRole.deleteMany({ where: { userId: targetId } });
          for (const role of roles) {
            await tx.userRole.create({
              data: { userId: targetId, roleId: role.id, assignedByUserId: req.authUser!.id },
            });
          }
          await tx.user.update({ where: { id: targetId }, data: { tokenVersion: { increment: 1 } } });
          await tx.userSession.updateMany({
            where: { userId: targetId, revokedAt: null },
            data: { revokedAt: new Date(), revokedReason: 'ROLES_UPDATED' },
          });
        });

        await recordAudit({
          actorUserId: req.authUser!.id,
          actorRole: req.authUser!.roles[0],
          action: 'USER_ROLES_UPDATED',
          entityType: 'User',
          entityId: targetId,
          after: { roles: body.roleCodes },
          ipAddress: req.ip,
        });

        sendSuccess(req, res, { userId: targetId, roles: body.roleCodes }, { message: 'Roles updated.' });
      } catch (error) {
        next(error);
      }
    },
  );

  router.patch(
    '/:id',
    requireAuth,
    requirePermission('employees:manage'),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const body = updateUserSchema.parse(req.body);
        const prisma = getPrismaClient();
        const targetId = String(req.params.id);

        const existing = await prisma.user.findUnique({ where: { id: targetId } });
        if (!existing || existing.deletedAt) {
          throw new AppHttpError(404, 'USER_NOT_FOUND', 'Employee account not found.');
        }

        const updated = await prisma.user.update({
          where: { id: targetId },
          data: {
            ...(body.fullName !== undefined ? { fullName: sanitizeText(body.fullName) } : {}),
            ...(body.branchName !== undefined ? { branchName: sanitizeText(body.branchName) } : {}),
            ...(body.maxPurchaseLimit !== undefined ? { maxPurchaseLimit: body.maxPurchaseLimit.toFixed(2) } : {}),
          },
          select: {
            id: true,
            employeeCode: true,
            fullName: true,
            branchName: true,
            maxPurchaseLimit: true,
            status: true,
          },
        });

        await recordAudit({
          actorUserId: req.authUser!.id,
          actorRole: req.authUser!.roles[0],
          action: 'USER_PROFILE_UPDATED',
          entityType: 'User',
          entityId: targetId,
          before: {
            fullName: existing.fullName,
            branchName: existing.branchName,
            maxPurchaseLimit: existing.maxPurchaseLimit.toFixed(2),
          },
          after: {
            fullName: updated.fullName,
            branchName: updated.branchName,
            maxPurchaseLimit: updated.maxPurchaseLimit.toFixed(2),
          },
          ipAddress: req.ip,
        });

        sendSuccess(
          req,
          res,
          { ...updated, maxPurchaseLimit: updated.maxPurchaseLimit.toFixed(2) },
          { message: 'Employee profile updated.' },
        );
      } catch (error) {
        next(error);
      }
    },
  );

  return router;
}
