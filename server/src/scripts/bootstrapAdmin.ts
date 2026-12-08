import 'dotenv/config';
import argon2 from 'argon2';
import { z } from 'zod';
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { User } from '../models/User.js';
import { runAuditTransaction } from '../services/auditService.js';
import { passwordSchema } from '../validators/authValidators.js';

const bootstrapSchema = z.object({
  MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),
  ADMIN_BOOTSTRAP_NAME: z.string().trim().min(2).max(100),
  ADMIN_BOOTSTRAP_EMAIL: z.string().trim().email().max(254).toLowerCase(),
  ADMIN_BOOTSTRAP_PASSWORD: passwordSchema,
});

async function runBootstrap(): Promise<void> {
  const parsed = bootstrapSchema.safeParse(process.env);
  if (!parsed.success) {
    console.error(
      'Missing or invalid admin bootstrap environment variables (MONGODB_URI, ADMIN_BOOTSTRAP_NAME, ADMIN_BOOTSTRAP_EMAIL, ADMIN_BOOTSTRAP_PASSWORD):'
    );
    for (const issue of parsed.error.issues) {
      console.error(`  - ${issue.path.join('.')}: ${issue.message}`);
    }
    process.exit(1);
  }

  const {
    MONGODB_URI,
    ADMIN_BOOTSTRAP_NAME,
    ADMIN_BOOTSTRAP_EMAIL,
    ADMIN_BOOTSTRAP_PASSWORD,
  } = parsed.data;

  await connectDatabase(MONGODB_URI);

  try {
    const existingAdmin = await User.findOne({ role: 'ADMIN' });
    if (existingAdmin) {
      console.error(
        `Bootstrap aborted: an administrator account already exists (${existingAdmin.email}).`
      );
      process.exitCode = 1;
      return;
    }

    const existingEmail = await User.findOne({ email: ADMIN_BOOTSTRAP_EMAIL });
    if (existingEmail) {
      console.error(
        `Bootstrap aborted: email ${ADMIN_BOOTSTRAP_EMAIL} is already registered.`
      );
      process.exitCode = 1;
      return;
    }

    const passwordHash = await argon2.hash(ADMIN_BOOTSTRAP_PASSWORD, {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 1,
    });

    const { result: adminUser } = await runAuditTransaction(async (session) => {
      const [created] = await User.create(
        [
          {
            fullName: ADMIN_BOOTSTRAP_NAME,
            email: ADMIN_BOOTSTRAP_EMAIL,
            passwordHash,
            role: 'ADMIN',
            isActive: true,
          },
        ],
        { session }
      );

      return {
        result: created,
        audit: {
          actorId: created._id,
          action: 'REGISTER' as const,
          metadata: {
            bootstrapAdmin: true,
            email: created.email,
          },
        },
      };
    });

    console.log(
      `[TrustVault] Admin account provisioned successfully: ${adminUser.email} (id=${adminUser._id.toString()})`
    );
  } finally {
    await disconnectDatabase();
  }
}

runBootstrap().catch((err) => {
  console.error('[TrustVault] Admin bootstrap failed:', err);
  process.exit(1);
});
