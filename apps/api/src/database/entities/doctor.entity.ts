import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  OneToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { Clinic } from './clinic.entity';
import { User } from './user.entity';
import { Department } from './department.entity';
import { DoctorSchedule } from './doctor-schedule.entity';
import { DoctorScheduleOverride } from './doctor-schedule-override.entity';
import { Booking } from './booking.entity';
import { Invoice } from './invoice.entity';
import { DoctorAttendance } from './doctor-attendance.entity';

@Entity('doctors')
@Unique(['clinicId', 'slug'])
export class Doctor {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'clinic_id', type: 'char', length: 36 })
  clinicId!: string;

  @Column({ name: 'user_id', type: 'char', length: 36, unique: true, nullable: true })
  userId!: string | null;

  @Column({ name: 'department_id', type: 'char', length: 36, nullable: true })
  departmentId!: string | null;

  @Column({ name: 'full_name', type: 'varchar', length: 150 })
  fullName!: string;

  @Column({ type: 'varchar', length: 100 })
  slug!: string;

  @Column({ type: 'varchar', length: 120 })
  specialty!: string;

  @Column({ name: 'consultation_fee', type: 'decimal', precision: 10, scale: 2, default: '0.00' })
  consultationFee!: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  education!: string | null;

  @Column({ name: 'experience_years', type: 'smallint', unsigned: true, nullable: true })
  experienceYears!: number | null;

  @Column({ type: 'text', nullable: true })
  bio!: string | null;

  @Column({ name: 'slot_duration_minutes', type: 'smallint', unsigned: true, default: 30 })
  slotDurationMinutes!: number;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive!: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 6 })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 6 })
  updatedAt!: Date;

  @DeleteDateColumn({ name: 'deleted_at', type: 'datetime', precision: 6, nullable: true })
  deletedAt!: Date | null;

  @ManyToOne(() => Clinic, (clinic) => clinic.doctors, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'clinic_id' })
  clinic!: Clinic;

  @OneToOne(() => User, (user) => user.doctor, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'user_id' })
  user!: User | null;

  @ManyToOne(() => Department, (department) => department.doctors, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'department_id' })
  department!: Department | null;

  @OneToMany(() => DoctorSchedule, (schedule) => schedule.doctor)
  schedules!: DoctorSchedule[];

  @OneToMany(() => DoctorScheduleOverride, (override) => override.doctor)
  scheduleOverrides!: DoctorScheduleOverride[];

  @OneToMany(() => Booking, (booking) => booking.doctor)
  bookings!: Booking[];

  @OneToMany(() => Invoice, (invoice) => invoice.doctor)
  invoices!: Invoice[];

  @OneToMany(() => DoctorAttendance, (attendance) => attendance.doctor)
  attendances!: DoctorAttendance[];
}
