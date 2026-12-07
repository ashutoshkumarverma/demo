import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import type { ApiErrorDetail, ApiErrorResponse, ApiSuccessResponse, PaginationMeta } from '@masq/api-contracts';

export interface RequestWithContext extends Request {
  requestId?: string;
}

export class AppHttpError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: ApiErrorDetail[];

  constructor(statusCode: number, code: string, message: string, details?: ApiErrorDetail[]) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function attachRequestContext(req: RequestWithContext, res: Response, next: NextFunction): void {
  const incomingId = typeof req.headers['x-request-id'] === 'string' ? req.headers['x-request-id'] : '';
  const requestId = incomingId || `req_${crypto.randomBytes(6).toString('hex')}`;
  req.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);

  const startedAt = Date.now();
  res.on('finish', () => {
    const durationMs = Date.now() - startedAt;
    if (req.path.startsWith('/api')) {
      console.log(
        JSON.stringify({
          level: 'info',
          requestId,
          method: req.method,
          path: req.path,
          statusCode: res.statusCode,
          durationMs,
        }),
      );
    }
  });

  next();
}

export function sendSuccess<T>(
  req: RequestWithContext,
  res: Response,
  data: T,
  options?: { statusCode?: number; message?: string; pagination?: PaginationMeta },
): void {
  const payload: ApiSuccessResponse<T> = {
    success: true,
    ...(options?.message ? { message: options.message } : {}),
    data,
    meta: {
      requestId: req.requestId ?? 'req_unknown',
      timestamp: new Date().toISOString(),
      ...(options?.pagination ? { pagination: options.pagination } : {}),
    },
  };
  res.status(options?.statusCode ?? 200).json(payload);
}

export function globalErrorHandler(
  err: unknown,
  req: RequestWithContext,
  res: Response,
  _next: NextFunction,
): void {
  const requestId = req.requestId ?? 'req_unknown';
  let statusCode = 500;
  let code = 'INTERNAL_SERVER_ERROR';
  let message = 'An unexpected server error occurred.';
  let details: ApiErrorDetail[] | undefined;

  if (err instanceof AppHttpError) {
    statusCode = err.statusCode;
    code = err.code;
    message = err.message;
    details = err.details;
  } else if (err instanceof ZodError) {
    statusCode = 400;
    code = 'VALIDATION_ERROR';
    message = 'Request validation failed.';
    details = err.issues.map((issue) => ({
      field: issue.path.join('.'),
      issue: issue.message,
    }));
  } else if (err && typeof err === 'object' && 'code' in err) {
    const prismaCode = (err as { code?: string }).code;
    if (prismaCode === 'P2002') {
      statusCode = 409;
      code = 'UNIQUE_CONSTRAINT_VIOLATION';
      message = 'A record with the same unique identifier already exists.';
    } else if (prismaCode === 'P2025') {
      statusCode = 404;
      code = 'RESOURCE_NOT_FOUND';
      message = 'The requested record does not exist.';
    }
  }

  if (statusCode >= 500) {
    console.error(JSON.stringify({ level: 'error', requestId, path: req.path, error: String(err) }));
  }

  const errorPayload: ApiErrorResponse = {
    success: false,
    error: { code, message, ...(details ? { details } : {}) },
    meta: {
      requestId,
      timestamp: new Date().toISOString(),
    },
  };
  res.status(statusCode).json(errorPayload);
}
