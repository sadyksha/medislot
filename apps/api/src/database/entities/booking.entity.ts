import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  OneToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { BookingSource, BookingStatus } from '../enums';
import { Clinic } from './clinic.entity';
import { Doctor } from './doctor.entity';
import { Patient } from './patient.entity';
import { User } from './user.entity';
import { Invoice } from './invoice.entity';
import { Notification } from './notification.entity';

@Entity('bookings')
@Index(['clinicId', 'bookingDate', 'status'])
@Index(['clinicId', 'doctorId', 'bookingDate', 'startTime'])
@Index(['clinicId', 'patientId', 'bookingDate'])
// DB-level double-booking guard: active_slot_key is NULL for cancelled bookings, and MySQL
// allows many NULLs in a UNIQUE index, so only one non-cancelled booking can own a slot.
@Index('UQ_bookings_active_slot', ['activeSlotKey'], { unique: true })
export class Booking {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'clinic_id', type: 'char', length: 36 })
  clinicId!: string;

  @Column({ name: 'doctor_id', type: 'char', length: 36 })
  doctorId!: string;

  @Column({ name: 'patient_id', type: 'char', length: 36 })
  patientId!: string;

  @Column({ name: 'booking_reference', type: 'varchar', length: 32, unique: true })
  bookingReference!: string;

  @Column({ name: 'booking_date', type: 'date' })
  bookingDate!: string;

  // Generated column (not written by the app). See the UQ_bookings_active_slot index above.
  @Column({
    name: 'active_slot_key',
    type: 'varchar',
    length: 128,
    nullable: true,
    select: false,
    insert: false,
    update: false,
    generatedType: 'VIRTUAL',
    asExpression:
      "CASE WHEN `status` <> 'cancelled' THEN CONCAT(`doctor_id`, '|', `booking_date`, '|', `start_time`) ELSE NULL END",
  })
  activeSlotKey!: string | null;

  @Column({ name: 'start_time', type: 'time' })
  startTime!: string;

  @Column({ name: 'end_time', type: 'time' })
  endTime!: string;

  @Column({ type: 'enum', enum: BookingStatus, default: BookingStatus.CONFIRMED })
  status!: BookingStatus;

  @Column({ type: 'enum', enum: BookingSource, default: BookingSource.PUBLIC })
  source!: BookingSource;

  @Column({ name: 'visit_notes', type: 'text', nullable: true })
  visitNotes!: string | null;

  @Column({ name: 'cancellation_reason', type: 'varchar', length: 255, nullable: true })
  cancellationReason!: string | null;

  @Column({ name: 'cancelled_at', type: 'datetime', precision: 6, nullable: true })
  cancelledAt!: Date | null;

  @Column({ name: 'rescheduled_from_id', type: 'char', length: 36, nullable: true })
  rescheduledFromId!: string | null;

  @Column({ name: 'idempotency_key', type: 'varchar', length: 64, unique: true, nullable: true })
  idempotencyKey!: string | null;

  @Column({ name: 'created_by_user_id', type: 'char', length: 36, nullable: true })
  createdByUserId!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 6 })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 6 })
  updatedAt!: Date;

  @ManyToOne(() => Clinic, (clinic) => clinic.bookings, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'clinic_id' })
  clinic!: Clinic;

  @ManyToOne(() => Doctor, (doctor) => doctor.bookings, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'doctor_id' })
  doctor!: Doctor;

  @ManyToOne(() => Patient, (patient) => patient.bookings, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'patient_id' })
  patient!: Patient;

  @ManyToOne(() => Booking, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'rescheduled_from_id' })
  rescheduledFrom!: Booking | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'created_by_user_id' })
  createdByUser!: User | null;

  @OneToOne(() => Invoice, (invoice) => invoice.booking)
  invoice!: Invoice | null;

  @OneToMany(() => Notification, (notification) => notification.booking)
  notifications!: Notification[];
}
