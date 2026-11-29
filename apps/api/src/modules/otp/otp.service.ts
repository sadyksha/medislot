import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, randomInt, timingSafeEqual } from 'crypto';
import { DataSource, IsNull, MoreThan } from 'typeorm';
import { OtpVerification } from '../../database/entities';
import { OtpPurpose } from '../../database/enums';

const CODE_TTL_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const REQUEST_WINDOW_MS = 15 * 60 * 1000;
const MAX_REQUESTS_PER_WINDOW = 3;

/**
 * One-time codes for patient self-service. Codes are stored as HMACs, expire after 10 minutes,
 * allow five guesses, and are single-use.
 */
@Injectable()
export class OtpService {
  private readonly pepper: string;

  constructor(
    private readonly dataSource: DataSource,
    config: ConfigService,
  ) {
    // Keyed with the server secret, so a leaked database alone cannot be used to recover codes.
    this.pepper = config.get<string>('JWT_SECRET', 'medislot-dev-jwt-secret');
  }

  /**
   * Creates a new code and expires earlier ones for the same contact. Returns null when the contact has
   * hit the request limit. Callers must not reveal that, so the limit stays invisible to clients.
   */
  async issue(clinicId: string, contact: string, purpose: OtpPurpose): Promise<string | null> {
    const key = normalizeContact(contact);
    const now = new Date();

    return this.dataSource.transaction(async (manager) => {
      const recent = await manager.count(OtpVerification, {
        where: {
          clinicId,
          contact: key,
          purpose,
          createdAt: MoreThan(new Date(now.getTime() - REQUEST_WINDOW_MS)),
        },
      });
      if (recent >= MAX_REQUESTS_PER_WINDOW) return null;

      await manager.update(
        OtpVerification,
        { clinicId, contact: key, purpose, verifiedAt: IsNull(), expiresAt: MoreThan(now) },
        { expiresAt: now },
      );

      const code = randomInt(0, 1_000_000).toString().padStart(6, '0');
      await manager.save(
        manager.create(OtpVerification, {
          clinicId,
          contact: key,
          purpose,
          codeHash: this.hash(key, code),
          expiresAt: new Date(now.getTime() + CODE_TTL_MS),
          verifiedAt: null,
          attempts: 0,
        }),
      );
      return code;
    });
  }

  /**
   * Checks a code against the newest live code for this contact. Each guess counts, and a correct guess
   * consumes the code. Row locking stops parallel requests from getting extra guesses.
   */
  async verify(clinicId: string, contact: string, purpose: OtpPurpose, code: string): Promise<boolean> {
    const key = normalizeContact(contact);

    return this.dataSource.transaction(async (manager) => {
      const otp = await manager.findOne(OtpVerification, {
        where: {
          clinicId,
          contact: key,
          purpose,
          verifiedAt: IsNull(),
          expiresAt: MoreThan(new Date()),
        },
        order: { createdAt: 'DESC' },
        lock: { mode: 'pessimistic_write' },
      });
      if (!otp || otp.attempts >= MAX_ATTEMPTS) return false;

      otp.attempts += 1;
      const expected = Buffer.from(this.hash(key, code), 'hex');
      const actual = Buffer.from(otp.codeHash, 'hex');
      const matches = expected.length === actual.length && timingSafeEqual(expected, actual);

      if (matches) otp.verifiedAt = new Date();
      await manager.save(otp);
      return matches;
    });
  }

  private hash(contact: string, code: string): string {
    return createHmac('sha256', this.pepper).update(`${contact}:${code}`).digest('hex');
  }
}

export function normalizeContact(contact: string): string {
  return contact.trim().toLowerCase();
}
