import type { NextFunction, Response } from 'express';
import { AppHttpError, type RequestWithContext } from '../../common/api-response.ts';
import { ensureForeignKeys, getPrismaClient } from '../../prisma/prisma.service.ts';
import { verifyAccessToken } from './token.service.ts';

export interface AuthenticatedPrincipal {
  id: string;
  employeeCode: string;
  fullName: string;
  email: string;
  phone: string;
  branchName: string;
  maxPurchaseLimit: string;
  roles: string[];
  permissions: string[];
}

export interface AuthenticatedRequest extends RequestWithContext {
  authUser?: AuthenticatedPrincipal;
}

export async function requireAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new AppHttpError(401, 'UNAUTHORIZED', 'Authentication token is required.');
    }

    const rawToken = authHeader.slice('Bearer '.length).trim();
    const payload = verifyAccessToken(rawToken);
    if (!payload) {
      throw new AppHttpError(401, 'TOKEN_INVALID_OR_EXPIRED', 'Access token is invalid or expired.');
    }

    const prisma = getPrismaClient();
    await ensureForeignKeys(prisma);

    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      include: {
        userRoles: {
          include: {
            role: {
              include: {
                rolePermissions: {
                  include: { permission: true },
                },
              },
            },
          },
        },
      },
    });

    if (!user || user.deletedAt || user.status !== 'ACTIVE') {
      throw new AppHttpError(401, 'ACCOUNT_INACTIVE', 'Account is inactive or unavailable.');
    }

    if (user.tokenVersion !== payload.tv) {
      throw new AppHttpError(401, 'SESSION_REVOKED', 'Session has been invalidated. Please sign in again.');
    }

    const roles = user.userRoles.map((ur) => ur.role.code);
    const permissionSet = new Set<string>();
    for (const ur of user.userRoles) {
      for (const rp of ur.role.rolePermissions) {
        permissionSet.add(rp.permission.code);
      }
    }

    req.authUser = {
      id: user.id,
      employeeCode: user.employeeCode,
      fullName: user.fullName,
      email: user.email,
      phone: user.phone,
      branchName: user.branchName,
      maxPurchaseLimit: user.maxPurchaseLimit.toFixed(2),
      roles,
      permissions: Array.from(permissionSet),
    };

    next();
  } catch (err) {
    next(err);
  }
}

export function requirePermission(...requiredPermissions: string[]) {
  return (req: AuthenticatedRequest, _res: Response, next: NextFunction): void => {
    const principal = req.authUser;
    if (!principal) {
      next(new AppHttpError(401, 'UNAUTHORIZED', 'Authentication is required.'));
      return;
    }

    if (principal.roles.includes('SUPER_ADMIN')) {
      next();
      return;
    }

    const hasAll = requiredPermissions.every((code) => principal.permissions.includes(code));
    if (!hasAll) {
      next(
        new AppHttpError(
          403,
          'FORBIDDEN',
          `Missing required permission(s): ${requiredPermissions.join(', ')}`,
        ),
      );
      return;
    }

    next();
  };
}
