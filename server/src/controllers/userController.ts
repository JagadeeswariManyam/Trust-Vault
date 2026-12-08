import { NextFunction, Request, Response } from 'express';
import { User } from '../models/User.js';
import { BadRequestError } from '../utils/errors.js';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export async function searchUsersByEmail(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const rawEmail = typeof req.query.email === 'string' ? req.query.email.trim().toLowerCase() : '';
    if (rawEmail.length < 3) {
      throw new BadRequestError(
        'Enter at least 3 characters of the recipient email address to search',
        'SEARCH_QUERY_TOO_SHORT'
      );
    }

    const pattern = new RegExp(`^${escapeRegex(rawEmail)}`, 'i');
    const users = await User.find({
      email: pattern,
      isActive: true,
      _id: { $ne: req.currentUser!._id },
    })
      .select('_id fullName email')
      .limit(8)
      .lean();

    res.status(200).json({
      success: true,
      data: {
        users: users.map((u) => ({
          id: u._id.toString(),
          fullName: u.fullName,
          email: u.email,
        })),
      },
    });
  } catch (err) {
    next(err);
  }
}
