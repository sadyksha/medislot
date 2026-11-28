import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { Clinic } from './clinic.entity';
import { Doctor } from './doctor.entity';

@Entity('departments')
@Unique(['clinicId', 'name'])
export class Department {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'clinic_id', type: 'char', length: 36 })
  clinicId!: string;

  @Column({ type: 'varchar', length: 120 })
  name!: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  description!: string | null;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive!: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 6 })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 6 })
  updatedAt!: Date;

  @ManyToOne(() => Clinic, (clinic) => clinic.departments, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'clinic_id' })
  clinic!: Clinic;

  @OneToMany(() => Doctor, (doctor) => doctor.department)
  doctors!: Doctor[];
}
