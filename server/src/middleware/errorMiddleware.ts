import { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import mongoose from 'mongoose';
import { AppError, BadRequestError, ConflictError, PayloadTooLargeError } from '../utils/errors.js';

export function notFoundMiddleware(req: Request, res: Response): void {
  res.status(404).json({
    success: false,
    error: {
      code: 'ROUTE_NOT_FOUND',
      message: `Endpoint not found: ${req.method} ${req.path}`,
    },
  });
}

export function errorMiddleware(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      const sizedErr = new PayloadTooLargeError('Uploaded file exceeds maximum allowed size');
      res.status(sizedErr.statusCode).json({
        success: false,
        error: {
          code: sizedErr.code,
          message: sizedErr.message,
        },
      });
      return;
    }
    const uploadErr = new BadRequestError(`Upload error: ${err.message}`, 'UPLOAD_ERROR');
    res.status(uploadErr.statusCode).json({
      success: false,
      error: {
        code: uploadErr.code,
        message: uploadErr.message,
      },
    });
    return;
  }

  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      success: false,
      error: {
        code: err.code,
        message: err.message,
        ...(err.details ? { details: err.details } : {}),
      },
    });
    return;
  }

  if (err instanceof mongoose.Error.CastError) {
    res.status(400).json({
      success: false,
      error: {
        code: 'INVALID_IDENTIFIER',
        message: 'Invalid identifier format',
      },
    });
    return;
  }

  if (
    typeof err === 'object' &&
    err !== null &&
    (err as { code?: number }).code === 11000
  ) {
    const conflict = new ConflictError('Duplicate resource conflict');
    res.status(conflict.statusCode).json({
      success: false,
      error: {
        code: conflict.code,
        message: conflict.message,
      },
    });
    return;
  }

  if (process.env.NODE_ENV !== 'test') {
    console.error('[TrustVault Unhandled Error]', err);
  }

  res.status(500).json({
    success: false,
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected internal error occurred',
    },
  });
}
