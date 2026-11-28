import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { PaymentMethod, PaymentStatus } from '../enums';
import { Clinic } from './clinic.entity';
import { Booking } from './booking.entity';
import { Doctor } from './doctor.entity';
import { Patient } from './patient.entity';
import { User } from './user.entity';

@Entity('invoices')
@Unique(['clinicId', 'invoiceNumber'])
@Index(['clinicId', 'paymentStatus', 'paidAt'])
export class Invoice {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'clinic_id', type: 'char', length: 36 })
  clinicId!: string;

  @Column({ name: 'booking_id', type: 'char', length: 36, unique: true })
  bookingId!: string;

  @Column({ name: 'doctor_id', type: 'char', length: 36 })
  doctorId!: string;

  @Column({ name: 'patient_id', type: 'char', length: 36 })
  patientId!: string;

  @Column({ name: 'invoice_number', type: 'varchar', length: 40 })
  invoiceNumber!: string;

  @Column({ name: 'consultation_fee', type: 'decimal', precision: 10, scale: 2 })
  consultationFee!: string;

  @Column({ name: 'additional_charges', type: 'decimal', precision: 10, scale: 2, default: '0.00' })
  additionalCharges!: string;

  @Column({ name: 'additional_charges_note', type: 'varchar', length: 255, nullable: true })
  additionalChargesNote!: string | null;

  @Column({ name: 'total_amount', type: 'decimal', precision: 10, scale: 2 })
  totalAmount!: string;

  @Column({ type: 'varchar', length: 10 })
  currency!: string;

  @Column({ name: 'payment_status', type: 'enum', enum: PaymentStatus, default: PaymentStatus.UNPAID })
  paymentStatus!: PaymentStatus;

  @Column({ name: 'payment_method', type: 'enum', enum: PaymentMethod, nullable: true })
  paymentMethod!: PaymentMethod | null;

  @Column({ name: 'paid_at', type: 'datetime', precision: 6, nullable: true })
  paidAt!: Date | null;

  @Column({ name: 'issued_by_user_id', type: 'char', length: 36, nullable: true })
  issuedByUserId!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 6 })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 6 })
  updatedAt!: Date;

  @ManyToOne(() => Clinic, (clinic) => clinic.invoices, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'clinic_id' })
  clinic!: Clinic;

  @OneToOne(() => Booking, (booking) => booking.invoice, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'booking_id' })
  booking!: Booking;

  @ManyToOne(() => Doctor, (doctor) => doctor.invoices, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'doctor_id' })
  doctor!: Doctor;

  @ManyToOne(() => Patient, (patient) => patient.invoices, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'patient_id' })
  patient!: Patient;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'issued_by_user_id' })
  issuedByUser!: User | null;
}
