import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { verifyToken, JWTPayload } from '@/lib/auth/jwt';

// ==========================================
// 1. STRONGLY TYPED DOMAIN & API ERRORS
// ==========================================

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(message: string, statusCode = 500, code = 'INTERNAL_ERROR', details?: unknown) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class ValidationError extends AppError {
  constructor(message: string, details?: unknown) {
    super(message, 400, 'VALIDATION_ERROR', details);
    this.name = 'ValidationError';
  }
}

export class AuthenticationError extends AppError {
  constructor(message = 'Authentication required.') {
    super(message, 401, 'UNAUTHENTICATED');
    this.name = 'AuthenticationError';
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'Forbidden. You do not have permission to access this resource.') {
    super(message, 403, 'FORBIDDEN');
    this.name = 'ForbiddenError';
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Requested resource not found.') {
    super(message, 404, 'NOT_FOUND');
    this.name = 'NotFoundError';
  }
}

export class ConflictError extends AppError {
  constructor(message: string, details?: unknown) {
    super(message, 409, 'CONFLICT', details);
    this.name = 'ConflictError';
  }
}

export class DatabaseError extends AppError {
  constructor(message = 'Database operation failed.', details?: unknown) {
    super(message, 500, 'DATABASE_ERROR', details);
    this.name = 'DatabaseError';
  }
}

export class ServiceUnavailableError extends AppError {
  constructor(message = 'Service temporarily unavailable. Please try again later.') {
    super(message, 503, 'SERVICE_UNAVAILABLE');
    this.name = 'ServiceUnavailableError';
  }
}

// ==========================================
// 2. UNIFIED API ERROR RESPONSE HANDLER
// ==========================================

export function handleApiError(error: unknown): NextResponse {
  // 1. Custom Typed Domain Errors
  if (error instanceof AppError) {
    return NextResponse.json(
      {
        success: false,
        error: error.message,
        code: error.code,
        ...(error.details !== undefined ? { details: error.details } : {}),
      },
      { status: error.statusCode }
    );
  }

  // 2. Prisma Known Database Request Errors
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    switch (error.code) {
      case 'P2002': {
        const target = (error.meta?.target as string[]) || [];
        const fieldList = target.length > 0 ? target.join(', ') : 'unique constraint';
        return NextResponse.json(
          {
            success: false,
            error: `Conflict: A record with this ${fieldList} already exists in the database.`,
            code: 'UNIQUE_CONSTRAINT_VIOLATION',
          },
          { status: 409 }
        );
      }
      case 'P2025':
        return NextResponse.json(
          {
            success: false,
            error: 'The requested record could not be found.',
            code: 'RECORD_NOT_FOUND',
          },
          { status: 404 }
        );
      case 'P2003':
        return NextResponse.json(
          {
            success: false,
            error: 'Foreign key constraint failed. One or more referenced entities do not exist.',
            code: 'FOREIGN_KEY_VIOLATION',
          },
          { status: 400 }
        );
      case 'P2014':
        return NextResponse.json(
          {
            success: false,
            error: 'The change you are trying to make would violate the required relation between records.',
            code: 'RELATION_VIOLATION',
          },
          { status: 409 }
        );
      case 'P2028':
        return NextResponse.json(
          {
            success: false,
            error: 'Database transaction timed out while connecting to the database. Please try again.',
            code: 'TRANSACTION_TIMEOUT',
          },
          { status: 503 }
        );
      default:
        console.error('Unhandled Prisma error code:', error.code, error.message);
        return NextResponse.json(
          {
            success: false,
            error: `Database constraint error (${error.code}).`,
            code: 'DATABASE_ERROR',
          },
          { status: 500 }
        );
    }
  }

  // 3. Prisma Connection / Initialization Outages
  if (error instanceof Prisma.PrismaClientInitializationError) {
    console.error('PrismaClientInitializationError:', error.message);
    return NextResponse.json(
      {
        success: false,
        error: 'Database service is temporarily unavailable. Please try again later.',
        code: 'SERVICE_UNAVAILABLE',
      },
      { status: 503 }
    );
  }

  // 4. Standard JavaScript Error
  if (error instanceof Error) {
    console.error('API Error:', error.message, error.stack);
    return NextResponse.json(
      {
        success: false,
        error: error.message || 'An unexpected error occurred.',
        code: 'INTERNAL_SERVER_ERROR',
      },
      { status: 500 }
    );
  }

  // 5. Unknown Fallback
  console.error('Unknown API error thrown:', error);
  return NextResponse.json(
    {
      success: false,
      error: 'An internal server error occurred.',
      code: 'UNKNOWN_ERROR',
    },
    { status: 500 }
  );
}

// ==========================================
// 3. AUTHENTICATION & RBAC ENFORCEMENT
// ==========================================

export async function requireAuth(
  req: NextRequest,
  allowedRoles?: string[]
): Promise<JWTPayload> {
  const sessionToken = req.cookies.get('hms_session')?.value;
  if (!sessionToken) {
    throw new AuthenticationError('Authentication required.');
  }

  const session = await verifyToken(sessionToken);
  if (!session || !session.userId || !session.role) {
    throw new AuthenticationError('Invalid or expired session. Please log in again.');
  }

  if (allowedRoles && allowedRoles.length > 0) {
    const userRole = session.role.toUpperCase();
    const normalizedAllowed = allowedRoles.map((r) => r.toUpperCase());

    // Super Admin has master authority across all roles
    const isAllowed = userRole === 'SUPER_ADMIN' || normalizedAllowed.includes(userRole);
    if (!isAllowed) {
      throw new ForbiddenError(
        `Forbidden. Role "${session.role}" is not authorized for this action.`
      );
    }
  }

  return session;
}

// ==========================================
// 4. DEMO / FALLBACK GATING POLICY
// ==========================================

/**
 * Returns true ONLY when in non-production environment AND demo fallback
 * is explicitly opted into via ENABLE_DEMO_FALLBACK="true".
 * Strictly returns false in production to prevent data leakage or silent false writes.
 */
export function isDemoFallbackAllowed(): boolean {
  const isProd = process.env.NODE_ENV === 'production';
  return !isProd && process.env.ENABLE_DEMO_FALLBACK === 'true';
}

// ==========================================
// 5. DATA VALIDATION & NORMALIZATION HELPERS
// ==========================================

export function normalizeCode(code: unknown, fieldName = 'Code'): string {
  if (typeof code !== 'string' || !code.trim()) {
    throw new ValidationError(`${fieldName} is required and cannot be empty.`);
  }
  return code.trim().toUpperCase();
}

export function validateRequiredString(val: unknown, fieldName: string): string {
  if (typeof val !== 'string' || !val.trim()) {
    throw new ValidationError(`${fieldName} is required and cannot be empty.`);
  }
  return val.trim();
}

export function validatePositiveNumber(val: unknown, fieldName: string): number {
  const num = Number(val);
  if (isNaN(num) || num <= 0) {
    throw new ValidationError(`${fieldName} must be a positive number greater than zero.`);
  }
  return num;
}

export function validateNonNegativeNumber(val: unknown, fieldName: string): number {
  const num = Number(val);
  if (isNaN(num) || num < 0) {
    throw new ValidationError(`${fieldName} must be a non-negative number (>= 0).`);
  }
  return num;
}

export function validateCapacity(capacity: unknown, fieldName = 'Capacity'): number {
  const num = validatePositiveNumber(capacity, fieldName);
  if (!Number.isInteger(num)) {
    throw new ValidationError(`${fieldName} must be a valid whole integer.`);
  }
  return num;
}

export function validateDateRange(
  from: string | Date | undefined,
  to: string | Date | undefined,
  fromLabel = 'Start date',
  toLabel = 'End date'
): { fromDate: Date; toDate: Date } {
  if (!from) throw new ValidationError(`${fromLabel} is required.`);
  if (!to) throw new ValidationError(`${toLabel} is required.`);

  const fromDate = new Date(from);
  const toDate = new Date(to);

  if (isNaN(fromDate.getTime())) {
    throw new ValidationError(`${fromLabel} must be a valid date format.`);
  }
  if (isNaN(toDate.getTime())) {
    throw new ValidationError(`${toLabel} must be a valid date format.`);
  }
  if (fromDate > toDate) {
    throw new ValidationError(`${fromLabel} cannot be after ${toLabel}.`);
  }

  return { fromDate, toDate };
}

// ==========================================
// 6. TRANSACTIONAL AUDIT LOG HELPER
// ==========================================

export async function logAuditEventTx(
  tx: any,
  action: string,
  actor: string,
  role: string,
  details: string,
  userId?: string | null
): Promise<void> {
  try {
    if (tx && tx.auditLog && typeof tx.auditLog.create === 'function') {
      await tx.auditLog.create({
        data: {
          action,
          entity: 'TRANSACTION',
          entityId: action,
          description: `${actor} (${role}): ${details}`,
          userId: userId || null,
        },
      });
    }
  } catch (err) {
    // Audit log should not abort main domain transaction
    console.warn('logAuditEventTx non-blocking warning:', err);
  }
}

