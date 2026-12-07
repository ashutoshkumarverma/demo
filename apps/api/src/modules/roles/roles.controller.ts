import { Router } from 'express';
import { z } from 'zod';
import { AppHttpError, sendSuccess } from '../../common/api-response.ts';
import { getPrismaClient } from '../../prisma/prisma.service.ts';
import { recordAudit } from '../audit/audit.service.ts';
import { requireAuth, requirePermission, type AuthenticatedRequest } from '../auth/auth.guard.ts';

const updateRolePermissionsSchema = z.object({
  permissionCodes: z.array(z.string().trim().min(2)).min(1, 'At least one permission must remain assigned.'),
});

export function createRolesRouter(): Router {
  const router = Router();

  router.get('/', requireAuth, requirePermission('roles:read'), async (req: AuthenticatedRequest, res, next) => {
    try {
      const prisma = getPrismaClient();
      const roles = await prisma.role.findMany({
        where: { deletedAt: null },
        orderBy: { code: 'asc' },
        include: {
          rolePermissions: {
            include: { permission: { select: { code: true, module: true, description: true } } },
          },
        },
      });
      sendSuccess(
        req,
        res,
        roles.map((r) => ({
          id: r.id,
          code: r.code,
          name: r.name,
          description: r.description,
          permissions: r.rolePermissions.map((rp) => rp.permission),
        })),
      );
    } catch (error) {
      next(error);
    }
  });

  router.patch(
    '/:id/permissions',
    requireAuth,
    requirePermission('roles:manage'),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const prisma = getPrismaClient();
        const roleId = String(req.params.id);
        const body = updateRolePermissionsSchema.parse(req.body);

        const role = await prisma.role.findUnique({
          where: { id: roleId },
          include: {
            rolePermissions: { include: { permission: { select: { code: true } } } },
          },
        });
        if (!role || role.deletedAt) {
          throw new AppHttpError(404, 'ROLE_NOT_FOUND', 'Role not found.');
        }
        if (role.code === 'SUPER_ADMIN') {
          throw new AppHttpError(
            403,
            'SUPER_ADMIN_IMMUTABLE',
            'SUPER_ADMIN retains full system permissions and cannot be restricted.',
          );
        }

        const uniqueCodes = Array.from(new Set(body.permissionCodes));
        const perms = await prisma.permission.findMany({
          where: { code: { in: uniqueCodes } },
        });
        if (perms.length !== uniqueCodes.length) {
          throw new AppHttpError(400, 'INVALID_PERMISSION', 'One or more specified permission codes do not exist.');
        }

        const priorCodes = role.rolePermissions.map((rp) => rp.permission.code);

        await prisma.$transaction(async (tx) => {
          await tx.rolePermission.deleteMany({ where: { roleId: role.id } });
          for (const perm of perms) {
            await tx.rolePermission.create({
              data: { roleId: role.id, permissionId: perm.id },
            });
          }
          const assignedUsers = await tx.userRole.findMany({
            where: { roleId: role.id },
            select: { userId: true },
          });
          if (assignedUsers.length > 0) {
            await tx.user.updateMany({
              where: { id: { in: assignedUsers.map((u) => u.userId) } },
              data: { tokenVersion: { increment: 1 } },
            });
          }
        });

        await recordAudit({
          actorUserId: req.authUser!.id,
          actorRole: req.authUser!.roles[0],
          action: 'ROLE_PERMISSIONS_UPDATED',
          entityType: 'Role',
          entityId: role.id,
          before: { roleCode: role.code, permissions: priorCodes },
          after: { roleCode: role.code, permissions: uniqueCodes },
          ipAddress: req.ip,
        });

        const updated = await prisma.role.findUniqueOrThrow({
          where: { id: role.id },
          include: {
            rolePermissions: {
              include: { permission: { select: { code: true, module: true, description: true } } },
            },
          },
        });

        sendSuccess(
          req,
          res,
          {
            id: updated.id,
            code: updated.code,
            name: updated.name,
            description: updated.description,
            permissions: updated.rolePermissions.map((rp) => rp.permission),
          },
          { message: `Updated permissions for role ${updated.code}.` },
        );
      } catch (error) {
        next(error);
      }
    },
  );

  return router;
}

export function createPermissionsRouter(): Router {
  const router = Router();

  router.get('/', requireAuth, requirePermission('roles:read'), async (req: AuthenticatedRequest, res, next) => {
    try {
      const prisma = getPrismaClient();
      const permissions = await prisma.permission.findMany({ orderBy: [{ module: 'asc' }, { code: 'asc' }] });
      sendSuccess(req, res, permissions);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
