import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { ClinicStatus } from '../enums';
import { User } from './user.entity';
import { Department } from './department.entity';
import { Doctor } from './doctor.entity';
import { Patient } from './patient.entity';
import { Booking } from './booking.entity';
import { Invoice } from './invoice.entity';
import { DoctorAttendance } from './doctor-attendance.entity';

@Entity('clinics')
export class Clinic {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 150 })
  name!: string;

  @Column({ type: 'varchar', length: 100, unique: true })
  slug!: string;

  @Column({ type: 'enum', enum: ClinicStatus, default: ClinicStatus.DEMO })
  status!: ClinicStatus;

  @Column({ type: 'varchar', length: 255, nullable: true })
  address!: string | null;

  @Column({ type: 'varchar', length: 40, nullable: true })
  phone!: string | null;

  @Column({ type: 'varchar', length: 64, default: 'UTC' })
  timezone!: string;

  @Column({ name: 'working_days', type: 'json' })
  workingDays!: number[];

  @Column({ type: 'varchar', length: 10, default: 'GBP' })
  currency!: string;

  @Column({ type: 'decimal', precision: 10, scale: 7, nullable: true })
  latitude!: string | null;

  @Column({ type: 'decimal', precision: 10, scale: 7, nullable: true })
  longitude!: string | null;

  @Column({ name: 'attendance_radius_meters', type: 'int', unsigned: true, default: 150 })
  attendanceRadiusMeters!: number;

  @Column({ name: 'theme_primary_color', type: 'varchar', length: 20, nullable: true })
  themePrimaryColor!: string | null;

  @Column({ name: 'theme_accent_color', type: 'varchar', length: 20, nullable: true })
  themeAccentColor!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 6 })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 6 })
  updatedAt!: Date;

  @DeleteDateColumn({ name: 'deleted_at', type: 'datetime', precision: 6, nullable: true })
  deletedAt!: Date | null;

  @OneToMany(() => User, (user) => user.clinic)
  users!: User[];

  @OneToMany(() => Department, (department) => department.clinic)
  departments!: Department[];

  @OneToMany(() => Doctor, (doctor) => doctor.clinic)
  doctors!: Doctor[];

  @OneToMany(() => Patient, (patient) => patient.clinic)
  patients!: Patient[];

  @OneToMany(() => Booking, (booking) => booking.clinic)
  bookings!: Booking[];

  @OneToMany(() => Invoice, (invoice) => invoice.clinic)
  invoices!: Invoice[];

  @OneToMany(() => DoctorAttendance, (attendance) => attendance.clinic)
  attendances!: DoctorAttendance[];
}
