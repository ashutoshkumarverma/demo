import { Router } from 'express';
import { z } from 'zod';
import { sendSuccess } from '../../common/api-response.ts';
import { createRateLimiter } from '../../common/rate-limiter.ts';
import { requireAuth, type AuthenticatedRequest } from './auth.guard.ts';
import { AuthService } from './auth.service.ts';

const passwordPolicy = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128)
  .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
  .regex(/[a-z]/, 'Password must contain at least one lowercase letter')
  .regex(/[0-9]/, 'Password must contain at least one digit');

const bootstrapSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email(),
  phone: z.string().trim().min(6).max(24),
  password: passwordPolicy,
});

const registerSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email(),
  phone: z.string().trim().min(6).max(24),
  password: passwordPolicy,
  branchName: z.string().trim().min(2).max(80).optional(),
});

const loginSchema = z.object({
  identifier: z.string().trim().min(3, 'Email or mobile number is required'),
  password: z.string().min(1, 'Password is required'),
});

const refreshSchema = z.object({
  refreshToken: z.string().min(16),
});

const logoutSchema = z.object({
  refreshToken: z.string().optional(),
  logoutAll: z.boolean().optional(),
});

const forgotPasswordSchema = z.object({
  email: z.string().trim().email(),
});

const resetPasswordSchema = z.object({
  token: z.string().min(16),
  newPassword: passwordPolicy,
});

const otpRequestSchema = z.object({
  recipient: z.string().trim().min(4),
  channel: z.enum(['sms', 'email']),
});

export function createAuthRouter(): Router {
  const router = Router();
  const authService = new AuthService();
  const authRateLimit = createRateLimiter({ windowMs: 60_000, maxRequests: 25, keyPrefix: 'auth' });

  router.get('/bootstrap-status', async (req: AuthenticatedRequest, res, next) => {
    try {
      const status = await authService.getBootstrapStatus();
      sendSuccess(req, res, status);
    } catch (error) {
      next(error);
    }
  });

  router.post('/bootstrap-admin', authRateLimit, async (req: AuthenticatedRequest, res, next) => {
    try {
      const body = bootstrapSchema.parse(req.body);
      const result = await authService.bootstrapInitialAdmin({
        ...body,
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      sendSuccess(req, res, result, { statusCode: 201, message: 'Initial Super Admin created.' });
    } catch (error) {
      next(error);
    }
  });

  router.post('/register', authRateLimit, async (req: AuthenticatedRequest, res, next) => {
    try {
      const body = registerSchema.parse(req.body);
      const result = await authService.registerEmployee({
        ...body,
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      sendSuccess(req, res, result, {
        statusCode: 201,
        message: 'Registration submitted. Awaiting Admin approval.',
      });
    } catch (error) {
      next(error);
    }
  });

  router.post('/login', authRateLimit, async (req: AuthenticatedRequest, res, next) => {
    try {
      const body = loginSchema.parse(req.body);
      const result = await authService.loginWithPassword({
        ...body,
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      sendSuccess(req, res, result, { message: 'Signed in successfully.' });
    } catch (error) {
      next(error);
    }
  });

  router.post('/otp/request', authRateLimit, async (req: AuthenticatedRequest, res, next) => {
    try {
      const body = otpRequestSchema.parse(req.body);
      const result = await authService.requestOtp(body);
      sendSuccess(req, res, result);
    } catch (error) {
      next(error);
    }
  });

  router.post('/refresh', authRateLimit, async (req: AuthenticatedRequest, res, next) => {
    try {
      const body = refreshSchema.parse(req.body);
      const result = await authService.refreshSession({
        refreshToken: body.refreshToken,
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      sendSuccess(req, res, result);
    } catch (error) {
      next(error);
    }
  });

  router.post('/logout', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const body = logoutSchema.parse(req.body ?? {});
      await authService.logout({
        userId: req.authUser!.id,
        refreshToken: body.refreshToken,
        logoutAll: body.logoutAll,
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      sendSuccess(req, res, { loggedOut: true }, { message: 'Session terminated.' });
    } catch (error) {
      next(error);
    }
  });

  router.post('/forgot-password', authRateLimit, async (req: AuthenticatedRequest, res, next) => {
    try {
      const body = forgotPasswordSchema.parse(req.body);
      const result = await authService.requestPasswordReset({ email: body.email, ipAddress: req.ip });
      sendSuccess(req, res, result);
    } catch (error) {
      next(error);
    }
  });

  router.post('/reset-password', authRateLimit, async (req: AuthenticatedRequest, res, next) => {
    try {
      const body = resetPasswordSchema.parse(req.body);
      await authService.resetPasswordWithToken({
        token: body.token,
        newPassword: body.newPassword,
        ipAddress: req.ip,
      });
      sendSuccess(req, res, { reset: true }, { message: 'Password updated successfully.' });
    } catch (error) {
      next(error);
    }
  });

  router.get('/me', requireAuth, async (req: AuthenticatedRequest, res) => {
    sendSuccess(req, res, req.authUser);
  });

  return router;
}
