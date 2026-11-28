import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { AttendanceStatus } from '../enums';
import { Clinic } from './clinic.entity';
import { Doctor } from './doctor.entity';
import { User } from './user.entity';

@Entity('doctor_attendances')
@Unique(['doctorId', 'attendanceDate'])
export class DoctorAttendance {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'clinic_id', type: 'char', length: 36 })
  clinicId!: string;

  @Column({ name: 'doctor_id', type: 'char', length: 36 })
  doctorId!: string;

  @Column({ name: 'attendance_date', type: 'date' })
  attendanceDate!: string;

  @Column({ name: 'check_in_at', type: 'datetime', precision: 6, nullable: true })
  checkInAt!: Date | null;

  @Column({ name: 'check_out_at', type: 'datetime', precision: 6, nullable: true })
  checkOutAt!: Date | null;

  @Column({ name: 'check_in_lat', type: 'decimal', precision: 10, scale: 7, nullable: true })
  checkInLat!: string | null;

  @Column({ name: 'check_in_lng', type: 'decimal', precision: 10, scale: 7, nullable: true })
  checkInLng!: string | null;

  @Column({ name: 'check_in_distance_meters', type: 'int', unsigned: true, nullable: true })
  checkInDistanceMeters!: number | null;

  @Column({ name: 'check_out_lat', type: 'decimal', precision: 10, scale: 7, nullable: true })
  checkOutLat!: string | null;

  @Column({ name: 'check_out_lng', type: 'decimal', precision: 10, scale: 7, nullable: true })
  checkOutLng!: string | null;

  @Column({ name: 'check_out_distance_meters', type: 'int', unsigned: true, nullable: true })
  checkOutDistanceMeters!: number | null;

  @Column({ name: 'geofence_verified', type: 'boolean', default: false })
  geofenceVerified!: boolean;

  @Column({ type: 'enum', enum: AttendanceStatus, default: AttendanceStatus.PRESENT })
  status!: AttendanceStatus;

  @Column({ name: 'is_manual_override', type: 'boolean', default: false })
  isManualOverride!: boolean;

  @Column({ name: 'override_reason', type: 'varchar', length: 255, nullable: true })
  overrideReason!: string | null;

  @Column({ name: 'overridden_by_user_id', type: 'char', length: 36, nullable: true })
  overriddenByUserId!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 6 })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 6 })
  updatedAt!: Date;

  @ManyToOne(() => Clinic, (clinic) => clinic.attendances, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'clinic_id' })
  clinic!: Clinic;

  @ManyToOne(() => Doctor, (doctor) => doctor.attendances, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'doctor_id' })
  doctor!: Doctor;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'overridden_by_user_id' })
  overriddenByUser!: User | null;
}
