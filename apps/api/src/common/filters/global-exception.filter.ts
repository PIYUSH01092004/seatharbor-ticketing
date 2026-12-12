import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';
import type { RequestWithId } from '../middleware/correlation-id.middleware.js';

interface ErrorBody {
  statusCode: number;
  error: string;
  code: string;
  message: string;
  details?: string[];
  requestId?: string;
  timestamp: string;
  path: string;
}

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<RequestWithId>();

    const normalized = this.normalize(exception, req);
    if (normalized.statusCode >= 500) {
      this.logger.error(
        `[${req.requestId ?? 'no-req-id'}] ${req.method} ${req.originalUrl} -> ${normalized.statusCode} (${normalized.code})`,
        exception instanceof Error ? exception.stack : String(exception),
      );
    }

    res.status(normalized.statusCode).json(normalized);
  }

  private normalize(exception: unknown, req: RequestWithId): ErrorBody {
    const timestamp = new Date().toISOString();
    const path = req.originalUrl ?? req.url ?? '/';
    const requestId = req.requestId;

    if (exception instanceof HttpException) {
      const statusCode = exception.getStatus();
      const raw = exception.getResponse();

      if (typeof raw === 'string') {
        return {
          statusCode,
          error: HttpStatus[statusCode] ?? 'Error',
          code: this.defaultCodeForStatus(statusCode),
          message: raw,
          requestId,
          timestamp,
          path,
        };
      }

      const obj = raw as Record<string, unknown>;
      const rawMsg = obj.message;
      const details = Array.isArray(rawMsg) ? rawMsg.map(String) : undefined;
      const message = Array.isArray(rawMsg)
        ? rawMsg.map(String).join('; ')
        : typeof rawMsg === 'string'
          ? rawMsg
          : exception.message;

      return {
        statusCode,
        error: typeof obj.error === 'string' ? obj.error : (HttpStatus[statusCode] ?? 'Error'),
        code: typeof obj.code === 'string' ? obj.code : this.defaultCodeForStatus(statusCode),
        message,
        ...(details ? { details } : {}),
        requestId,
        timestamp,
        path,
      };
    }

    const rawErr = exception as {
      status?: number;
      statusCode?: number;
      type?: string;
      code?: string;
      message?: string;
      meta?: { code?: string };
    };

    if (rawErr?.type === 'entity.parse.failed') {
      return {
        statusCode: HttpStatus.BAD_REQUEST,
        error: 'Bad Request',
        code: 'INVALID_JSON_PAYLOAD',
        message: 'Malformed JSON request body.',
        requestId,
        timestamp,
        path,
      };
    }

    if (rawErr?.type === 'entity.too.large' || rawErr?.status === HttpStatus.PAYLOAD_TOO_LARGE) {
      return {
        statusCode: HttpStatus.PAYLOAD_TOO_LARGE,
        error: 'Payload Too Large',
        code: 'PAYLOAD_TOO_LARGE',
        message: 'Request payload exceeds maximum allowed size.',
        requestId,
        timestamp,
        path,
      };
    }

    const effectiveCode =
      rawErr?.code === 'P2010' && typeof rawErr?.meta?.code === 'string'
        ? rawErr.meta.code
        : rawErr?.code;

    if (effectiveCode === 'P2002' || effectiveCode === '23505') {
      return {
        statusCode: HttpStatus.CONFLICT,
        error: 'Conflict',
        code: 'UNIQUE_CONSTRAINT_VIOLATION',
        message: 'A conflicting record with this unique identifier already exists.',
        requestId,
        timestamp,
        path,
      };
    }

    if (effectiveCode === 'P2025') {
      return {
        statusCode: HttpStatus.NOT_FOUND,
        error: 'Not Found',
        code: 'RESOURCE_NOT_FOUND',
        message: 'Requested record was not found.',
        requestId,
        timestamp,
        path,
      };
    }

    if (effectiveCode === 'P2003' || effectiveCode === '23503') {
      return {
        statusCode: HttpStatus.CONFLICT,
        error: 'Conflict',
        code: 'FOREIGN_KEY_CONFLICT',
        message: 'Operation blocked by an existing relational dependency or missing reference.',
        requestId,
        timestamp,
        path,
      };
    }

    if (effectiveCode === '23514') {
      return {
        statusCode: HttpStatus.CONFLICT,
        error: 'Conflict',
        code: 'DATABASE_CHECK_VIOLATION',
        message: 'The requested change violates a database integrity constraint.',
        requestId,
        timestamp,
        path,
      };
    }

    if (effectiveCode === '22003') {
      return {
        statusCode: HttpStatus.BAD_REQUEST,
        error: 'Bad Request',
        code: 'NUMERIC_OUT_OF_RANGE',
        message: 'Numeric value exceeds supported database integer bounds.',
        requestId,
        timestamp,
        path,
      };
    }

    if (effectiveCode === '40001' || effectiveCode === '40P01') {
      return {
        statusCode: HttpStatus.CONFLICT,
        error: 'Conflict',
        code: 'CONCURRENCY_CONFLICT',
        message: 'Concurrent database update conflict detected; please retry.',
        requestId,
        timestamp,
        path,
      };
    }

    return {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'Internal Server Error',
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected error occurred.',
      requestId,
      timestamp,
      path,
    };
  }

  private defaultCodeForStatus(status: number): string {
    switch (status) {
      case HttpStatus.BAD_REQUEST:
        return 'VALIDATION_ERROR';
      case HttpStatus.UNAUTHORIZED:
        return 'UNAUTHORIZED';
      case HttpStatus.FORBIDDEN:
        return 'FORBIDDEN';
      case HttpStatus.NOT_FOUND:
        return 'NOT_FOUND';
      case HttpStatus.CONFLICT:
        return 'CONFLICT';
      case HttpStatus.TOO_MANY_REQUESTS:
        return 'RATE_LIMIT_EXCEEDED';
      default:
        return 'HTTP_ERROR';
    }
  }
}
