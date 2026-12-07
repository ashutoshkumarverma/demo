import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { ensureForeignKeys, getPrismaClient } from '../../prisma/prisma.service.ts';
import { AppHttpError } from '../../common/api-response.ts';
import { normalizePhoneNumber, sanitizeText } from '../../common/sanitize.ts';
import { recordAudit } from '../audit/audit.service.ts';
import { ConfiguredOtpProvider } from './otp.provider.ts';
import { generateOpaqueToken, hashOpaqueToken, signAccessToken } from './token.service.ts';

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MINUTES = 15;
const REFRESH_TOKEN_TTL_DAYS = 7;

export interface AuthTokensResponse {
  accessToken: string;
  refreshToken: string;
  expiresInSeconds: number;
  expiresAt: string;
  user: {
    id: string;
    employeeCode: string;
    fullName: string;
    email: string;
    phone: string;
    branchName: string;
    maxPurchaseLimit: string;
    roles: string[];
    permissions: string[];
  };
}

export class AuthService {
  private readonly otpProvider = new ConfiguredOtpProvider();

  async getBootstrapStatus() {
    const prisma = getPrismaClient();
    await ensureForeignKeys(prisma);

    const superAdminCount = await prisma.userRole.count({
      where: {
        role: { code: 'SUPER_ADMIN' },
        user: { deletedAt: null, status: 'ACTIVE' },
      },
    });

    const envPasswordConfigured = Boolean(
      process.env.ADMIN_BOOTSTRAP_PASSWORD && process.env.ADMIN_BOOTSTRAP_PASSWORD.length >= 8,
    );

    return {
      needsAdminSetup: superAdminCount === 0 && !envPasswordConfigured,
      otpConfigured: this.otpProvider.isConfigured(),
      passwordAuthEnabled: true,
    };
  }

  async bootstrapInitialAdmin(input: {
    fullName: string;
    email: string;
    phone: string;
    password: string;
    ipAddress?: string;
    userAgent?: string;
  }): Promise<AuthTokensResponse> {
    const prisma = getPrismaClient();
    await ensureForeignKeys(prisma);

    const existingSuperAdmins = await prisma.userRole.count({
      where: { role: { code: 'SUPER_ADMIN' }, user: { deletedAt: null } },
    });

    if (existingSuperAdmins > 0) {
      throw new AppHttpError(409, 'BOOTSTRAP_LOCKED', 'Initial Super Admin has already been configured.');
    }

    const email = sanitizeText(input.email).toLowerCase();
    const phone = normalizePhoneNumber(input.phone);
    const passwordHash = await bcrypt.hash(input.password, 12);

    const superRole = await prisma.role.findUnique({ where: { code: 'SUPER_ADMIN' } });
    if (!superRole) {
      throw new AppHttpError(500, 'SYSTEM_ROLES_MISSING', 'System roles have not been seeded.');
    }

    const created = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          employeeCode: 'MQT-EMP-0001',
          fullName: sanitizeText(input.fullName),
          email,
          phone,
          passwordHash,
          branchName: 'Head Office',
          maxPurchaseLimit: '1000000.00',
          status: 'ACTIVE',
        },
      });

      await tx.userRole.create({
        data: {
          userId: user.id,
          roleId: superRole.id,
          assignedByUserId: user.id,
        },
      });

      return user;
    });

    await recordAudit({
      actorUserId: created.id,
      actorRole: 'SUPER_ADMIN',
      action: 'AUTH_BOOTSTRAP_ADMIN',
      entityType: 'User',
      entityId: created.id,
      after: { email: created.email, employeeCode: created.employeeCode },
      ipAddress: input.ipAddress,
      userAgent: input.userAgent,
    });

    return this.issueSessionForUser(created.id, undefined, input.ipAddress, input.userAgent);
  }

  async registerEmployee(input: {
    fullName: string;
    email: string;
    phone: string;
    password: string;
    branchName?: string;
    ipAddress?: string;
    userAgent?: string;
  }) {
    const prisma = getPrismaClient();
    await ensureForeignKeys(prisma);

    const email = sanitizeText(input.email).toLowerCase();
    const phone = normalizePhoneNumber(input.phone);

    const existing = await prisma.user.findFirst({
      where: { OR: [{ email }, { phone }] },
    });
    if (existing) {
      throw new AppHttpError(409, 'DUPLICATE_ACCOUNT', 'An account with this email or mobile number already exists.');
    }

    const passwordHash = await bcrypt.hash(input.password, 12);
    const defaultRole = await prisma.role.findUnique({ where: { code: 'PURCHASE_EXECUTIVE' } });
    if (!defaultRole) {
      throw new AppHttpError(500, 'SYSTEM_ROLES_MISSING', 'Default employee role is not seeded.');
    }

    const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
    const created = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          employeeCode: `MQT-EMP-${suffix}`,
          fullName: sanitizeText(input.fullName),
          email,
          phone,
          passwordHash,
          branchName: sanitizeText(input.branchName || 'Head Office'),
          status: 'PENDING_APPROVAL',
        },
      });

      await tx.userRole.create({
        data: { userId: user.id, roleId: defaultRole.id },
      });

      // Notify active admins
      const admins = await tx.userRole.findMany({
        where: { role: { code: { in: ['SUPER_ADMIN', 'ADMIN'] } }, user: { status: 'ACTIVE', deletedAt: null } },
        select: { userId: true },
      });
      const uniqueAdminIds = Array.from(new Set(admins.map((a) => a.userId)));
      for (const adminId of uniqueAdminIds) {
        await tx.notification.create({
          data: {
            recipientUserId: adminId,
            type: 'NEW_EMPLOYEE_REGISTRATION',
            severity: 'ACTION_REQUIRED',
            title: 'New Employee Pending Approval',
            message: `${user.fullName} (${user.email}) registered and awaits activation.`,
            entityType: 'User',
            entityId: user.id,
          },
        });
      }

      return user;
    });

    await recordAudit({
      actorUserId: created.id,
      actorRole: 'PURCHASE_EXECUTIVE',
      action: 'AUTH_REGISTER_PENDING',
      entityType: 'User',
      entityId: created.id,
      after: { email: created.email, status: created.status },
      ipAddress: input.ipAddress,
      userAgent: input.userAgent,
    });

    return {
      id: created.id,
      employeeCode: created.employeeCode,
      fullName: created.fullName,
      email: created.email,
      status: created.status,
    };
  }

  async loginWithPassword(input: {
    identifier: string;
    password: string;
    ipAddress?: string;
    userAgent?: string;
  }): Promise<AuthTokensResponse> {
    const prisma = getPrismaClient();
    await ensureForeignKeys(prisma);

    const rawId = sanitizeText(input.identifier);
    const normalizedEmail = rawId.toLowerCase();
    const normalizedPhone = normalizePhoneNumber(rawId);

    const user = await prisma.user.findFirst({
      where: {
        deletedAt: null,
        OR: [{ email: normalizedEmail }, { phone: normalizedPhone }],
      },
    });

    if (!user) {
      throw new AppHttpError(401, 'INVALID_CREDENTIALS', 'Invalid email/mobile number or password.');
    }

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      const waitMins = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60000);
      throw new AppHttpError(
        429,
        'ACCOUNT_TEMPORARILY_LOCKED',
        `Account temporarily locked due to failed attempts. Try again in ${waitMins} minute(s).`,
      );
    }

    if (user.status === 'PENDING_APPROVAL') {
      throw new AppHttpError(403, 'ACCOUNT_PENDING_APPROVAL', 'Your account is pending Admin activation.');
    }
    if (user.status !== 'ACTIVE') {
      throw new AppHttpError(403, 'ACCOUNT_DISABLED', `Account is ${user.status.toLowerCase()}. Contact an Administrator.`);
    }

    const passwordValid = await bcrypt.compare(input.password, user.passwordHash);
    if (!passwordValid) {
      const nextCount = user.failedLoginCount + 1;
      const shouldLock = nextCount >= MAX_FAILED_ATTEMPTS;
      await prisma.user.update({
        where: { id: user.id },
        data: {
          failedLoginCount: nextCount,
          lockedUntil: shouldLock ? new Date(Date.now() + LOCKOUT_MINUTES * 60_000) : null,
        },
      });

      await recordAudit({
        actorUserId: user.id,
        action: 'AUTH_LOGIN_FAILED',
        entityType: 'User',
        entityId: user.id,
        after: { failedLoginCount: nextCount, locked: shouldLock },
        ipAddress: input.ipAddress,
        userAgent: input.userAgent,
      });

      throw new AppHttpError(401, 'INVALID_CREDENTIALS', 'Invalid email/mobile number or password.');
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date() },
    });

    await recordAudit({
      actorUserId: user.id,
      action: 'AUTH_LOGIN_SUCCESS',
      entityType: 'User',
      entityId: user.id,
      ipAddress: input.ipAddress,
      userAgent: input.userAgent,
    });

    return this.issueSessionForUser(user.id, undefined, input.ipAddress, input.userAgent);
  }

  async requestOtp(input: { recipient: string; channel: 'sms' | 'email' }) {
    if (!this.otpProvider.isConfigured()) {
      throw new AppHttpError(
        501,
        'OTP_PROVIDER_NOT_CONFIGURED',
        'OTP authentication requires an approved SMS or email provider configuration. Use password login or configure provider secrets.',
      );
    }

    const code = String(crypto.randomInt(100000, 999999));
    const dispatch = await this.otpProvider.sendOtp(input.recipient, input.channel, code);
    if (!dispatch.dispatched) {
      throw new AppHttpError(502, 'OTP_DISPATCH_FAILED', dispatch.reason || 'OTP provider failed.');
    }
    return { sent: true, channel: input.channel };
  }

  async refreshSession(input: {
    refreshToken: string;
    ipAddress?: string;
    userAgent?: string;
  }): Promise<AuthTokensResponse> {
    const prisma = getPrismaClient();
    await ensureForeignKeys(prisma);

    const tokenHash = hashOpaqueToken(input.refreshToken);
    const session = await prisma.userSession.findUnique({
      where: { refreshTokenHash: tokenHash },
      include: { user: true },
    });

    if (!session) {
      throw new AppHttpError(401, 'REFRESH_TOKEN_INVALID', 'Refresh token is invalid.');
    }

    // Refresh token reuse detection: revoke entire token family + invalidate access tokens
    if (session.revokedAt) {
      await prisma.$transaction([
        prisma.userSession.updateMany({
          where: { tokenFamilyId: session.tokenFamilyId, revokedAt: null },
          data: { revokedAt: new Date(), revokedReason: 'REFRESH_TOKEN_REUSE_DETECTED' },
        }),
        prisma.user.update({
          where: { id: session.userId },
          data: { tokenVersion: { increment: 1 } },
        }),
      ]);

      await recordAudit({
        actorUserId: session.userId,
        action: 'AUTH_REFRESH_REUSE_DETECTED',
        entityType: 'UserSession',
        entityId: session.id,
        ipAddress: input.ipAddress,
        userAgent: input.userAgent,
      });

      throw new AppHttpError(401, 'SESSION_COMPROMISED', 'Refresh token reuse detected. All sessions revoked.');
    }

    if (session.expiresAt <= new Date() || session.user.status !== 'ACTIVE' || session.user.deletedAt) {
      await prisma.userSession.update({
        where: { id: session.id },
        data: { revokedAt: new Date(), revokedReason: 'EXPIRED_OR_INACTIVE' },
      });
      throw new AppHttpError(401, 'REFRESH_TOKEN_EXPIRED', 'Session expired. Please sign in again.');
    }

    // Rotate refresh token atomically
    const issued = await this.issueSessionForUser(
      session.userId,
      session.tokenFamilyId,
      input.ipAddress,
      input.userAgent,
      session.id,
    );

    return issued;
  }

  async logout(input: {
    userId: string;
    refreshToken?: string;
    logoutAll?: boolean;
    ipAddress?: string;
    userAgent?: string;
  }) {
    const prisma = getPrismaClient();
    await ensureForeignKeys(prisma);

    if (input.logoutAll) {
      await prisma.$transaction([
        prisma.userSession.updateMany({
          where: { userId: input.userId, revokedAt: null },
          data: { revokedAt: new Date(), revokedReason: 'USER_LOGOUT_ALL' },
        }),
        prisma.user.update({
          where: { id: input.userId },
          data: { tokenVersion: { increment: 1 } },
        }),
      ]);
    } else if (input.refreshToken) {
      const tokenHash = hashOpaqueToken(input.refreshToken);
      await prisma.userSession.updateMany({
        where: { userId: input.userId, refreshTokenHash: tokenHash, revokedAt: null },
        data: { revokedAt: new Date(), revokedReason: 'USER_LOGOUT' },
      });
      await prisma.user.update({
        where: { id: input.userId },
        data: { tokenVersion: { increment: 1 } },
      });
    } else {
      await prisma.user.update({
        where: { id: input.userId },
        data: { tokenVersion: { increment: 1 } },
      });
    }

    await recordAudit({
      actorUserId: input.userId,
      action: input.logoutAll ? 'AUTH_LOGOUT_ALL' : 'AUTH_LOGOUT',
      entityType: 'User',
      entityId: input.userId,
      ipAddress: input.ipAddress,
      userAgent: input.userAgent,
    });
  }

  async requestPasswordReset(input: { email: string; ipAddress?: string }) {
    const prisma = getPrismaClient();
    await ensureForeignKeys(prisma);

    const email = sanitizeText(input.email).toLowerCase();
    const user = await prisma.user.findUnique({ where: { email } });

    if (user && !user.deletedAt) {
      const rawToken = generateOpaqueToken(32);
      const tokenHash = hashOpaqueToken(rawToken);
      await prisma.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash,
          expiresAt: new Date(Date.now() + 30 * 60_000),
        },
      });

      await recordAudit({
        actorUserId: user.id,
        action: 'AUTH_PASSWORD_RESET_REQUESTED',
        entityType: 'User',
        entityId: user.id,
        ipAddress: input.ipAddress,
      });

      if (this.otpProvider.isConfigured()) {
        await this.otpProvider.sendOtp(user.email, 'email', rawToken);
      }
    }

    return {
      accepted: true,
      message: 'If an active account matches that email, password reset instructions have been queued or contact your Administrator.',
    };
  }

  async resetPasswordWithToken(input: { token: string; newPassword: string; ipAddress?: string }) {
    const prisma = getPrismaClient();
    await ensureForeignKeys(prisma);

    const tokenHash = hashOpaqueToken(input.token);
    const resetRecord = await prisma.passwordResetToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!resetRecord || resetRecord.usedAt || resetRecord.expiresAt <= new Date()) {
      throw new AppHttpError(400, 'RESET_TOKEN_INVALID', 'Password reset token is invalid or expired.');
    }

    const passwordHash = await bcrypt.hash(input.newPassword, 12);
    await prisma.$transaction([
      prisma.passwordResetToken.update({
        where: { id: resetRecord.id },
        data: { usedAt: new Date() },
      }),
      prisma.user.update({
        where: { id: resetRecord.userId },
        data: { passwordHash, tokenVersion: { increment: 1 }, failedLoginCount: 0, lockedUntil: null },
      }),
      prisma.userSession.updateMany({
        where: { userId: resetRecord.userId, revokedAt: null },
        data: { revokedAt: new Date(), revokedReason: 'PASSWORD_RESET' },
      }),
    ]);

    await recordAudit({
      actorUserId: resetRecord.userId,
      action: 'AUTH_PASSWORD_RESET_COMPLETED',
      entityType: 'User',
      entityId: resetRecord.userId,
      ipAddress: input.ipAddress,
    });
  }

  private async issueSessionForUser(
    userId: string,
    existingFamilyId?: string,
    ipAddress?: string,
    userAgent?: string,
    previousSessionId?: string,
  ): Promise<AuthTokensResponse> {
    const prisma = getPrismaClient();
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: {
        userRoles: {
          include: {
            role: {
              include: {
                rolePermissions: { include: { permission: true } },
              },
            },
          },
        },
      },
    });

    const roles = user.userRoles.map((ur) => ur.role.code);
    const permissionSet = new Set<string>();
    for (const ur of user.userRoles) {
      for (const rp of ur.role.rolePermissions) {
        permissionSet.add(rp.permission.code);
      }
    }

    const access = signAccessToken({
      sub: user.id,
      email: user.email,
      roles,
      tv: user.tokenVersion,
    });

    const rawRefreshToken = generateOpaqueToken(48);
    const refreshTokenHash = hashOpaqueToken(rawRefreshToken);
    const familyId = existingFamilyId || crypto.randomUUID();
    const sessionExpiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_DAYS * 86_400_000);

    const newSession = await prisma.$transaction(async (tx) => {
      const createdSession = await tx.userSession.create({
        data: {
          userId: user.id,
          tokenFamilyId: familyId,
          refreshTokenHash,
          userAgent: userAgent?.slice(0, 255),
          ipAddress: ipAddress?.slice(0, 64),
          expiresAt: sessionExpiresAt,
        },
      });

      if (previousSessionId) {
        await tx.userSession.update({
          where: { id: previousSessionId },
          data: {
            revokedAt: new Date(),
            revokedReason: 'ROTATED',
            replacedBySessionId: createdSession.id,
          },
        });
      }

      return createdSession;
    });

    void newSession;

    return {
      accessToken: access.token,
      refreshToken: rawRefreshToken,
      expiresInSeconds: access.expiresInSeconds,
      expiresAt: access.expiresAt,
      user: {
        id: user.id,
        employeeCode: user.employeeCode,
        fullName: user.fullName,
        email: user.email,
        phone: user.phone,
        branchName: user.branchName,
        maxPurchaseLimit: user.maxPurchaseLimit.toFixed(2),
        roles,
        permissions: Array.from(permissionSet),
      },
    };
  }
}
