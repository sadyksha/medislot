import 'dotenv/config';
import * as bcrypt from 'bcryptjs';
import AppDataSource from '../data-source';
import { User } from '../entities';
import { UserRole } from '../enums';

async function seedSuperAdmin() {
  const email = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SUPER_ADMIN_PASSWORD;
  const fullName = process.env.SUPER_ADMIN_NAME?.trim() || 'MediSlot Super Admin';

  if (!email || !password) {
    throw new Error(
      'Missing SUPER_ADMIN_EMAIL or SUPER_ADMIN_PASSWORD in environment variables.',
    );
  }

  await AppDataSource.initialize();

  try {
    // Ensure schema is synced in dev if DB_SYNCHRONIZE=true
    if (process.env.DB_SYNCHRONIZE === 'true') {
      await AppDataSource.synchronize();
    }

    const userRepo = AppDataSource.getRepository(User);
    const existing = await userRepo.findOne({ where: { email } });
    const passwordHash = await bcrypt.hash(password, 10);

    if (existing) {
      existing.fullName = fullName;
      existing.passwordHash = passwordHash;
      existing.role = UserRole.SUPER_ADMIN;
      existing.clinicId = null;
      existing.isActive = true;
      await userRepo.save(existing);
      console.log(`Updated Super Admin account: ${email}`);
    } else {
      const superAdmin = userRepo.create({
        clinicId: null,
        fullName,
        email,
        passwordHash,
        role: UserRole.SUPER_ADMIN,
        isActive: true,
      });
      await userRepo.save(superAdmin);
      console.log(`Created Super Admin account: ${email}`);
    }
  } finally {
    await AppDataSource.destroy();
  }
}

seedSuperAdmin().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
