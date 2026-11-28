import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { OtpPurpose } from '../enums';
import { Clinic } from './clinic.entity';

@Entity('otp_verifications')
@Index(['clinicId', 'contact', 'expiresAt'])
export class OtpVerification {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'clinic_id', type: 'char', length: 36 })
  clinicId!: string;

  @Column({ type: 'varchar', length: 255 })
  contact!: string;

  @Column({ name: 'code_hash', type: 'varchar', length: 255 })
  codeHash!: string;

  @Column({ type: 'enum', enum: OtpPurpose, default: OtpPurpose.BOOKING_LOOKUP })
  purpose!: OtpPurpose;

  @Column({ name: 'expires_at', type: 'datetime', precision: 6 })
  expiresAt!: Date;

  @Column({ name: 'verified_at', type: 'datetime', precision: 6, nullable: true })
  verifiedAt!: Date | null;

  @Column({ type: 'tinyint', unsigned: true, default: 0 })
  attempts!: number;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 6 })
  createdAt!: Date;

  @ManyToOne(() => Clinic, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'clinic_id' })
  clinic!: Clinic;
}
