import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuthUser } from '../../common/auth';
import { recordAudit } from '../../common/audit/record-audit';
import { Department, Doctor } from '../../database/entities';
import { CreateDepartmentDto, UpdateDepartmentDto } from './dto/department.dto';

@Injectable()
export class DepartmentsService {
  constructor(
    @InjectRepository(Department)
    private readonly departmentRepo: Repository<Department>,
    @InjectRepository(Doctor)
    private readonly doctorRepo: Repository<Doctor>,
  ) {}

  async list(clinicId: string) {
    const departments = await this.departmentRepo.find({
      where: { clinicId },
      order: { name: 'ASC' },
    });

    const counts = await this.doctorRepo
      .createQueryBuilder('d')
      .select('d.department_id', 'departmentId')
      .addSelect('COUNT(d.id)', 'count')
      .where('d.clinic_id = :clinicId', { clinicId })
      .andWhere('d.deleted_at IS NULL')
      .groupBy('d.department_id')
      .getRawMany<{ departmentId: string; count: string }>();

    const countMap = new Map(counts.map((c) => [c.departmentId, Number(c.count)]));

    return departments.map((d) => ({
      ...d,
      doctorsCount: countMap.get(d.id) ?? 0,
    }));
  }

  async create(clinicId: string, dto: CreateDepartmentDto, actor: AuthUser, ipAddress?: string) {
    const name = dto.name.trim();
    await this.assertNameFree(clinicId, name);

    return this.departmentRepo.manager.transaction(async (manager) => {
      const department = await manager.save(
        manager.create(Department, {
          clinicId,
          name,
          description: dto.description?.trim() || null,
          isActive: dto.isActive ?? true,
        }),
      );

      await recordAudit(manager, {
        clinicId,
        actor,
        action: 'department.created',
        entityType: 'department',
        entityId: department.id,
        metadata: { name: department.name },
        ipAddress,
      });

      return department;
    });
  }

  async update(
    clinicId: string,
    id: string,
    dto: UpdateDepartmentDto,
    actor: AuthUser,
    ipAddress?: string,
  ) {
    const department = await this.findOwned(clinicId, id);
    const before = { name: department.name, isActive: department.isActive };

    if (dto.name !== undefined) {
      const name = dto.name.trim();
      if (name !== department.name) {
        await this.assertNameFree(clinicId, name);
      }
      department.name = name;
    }
    if (dto.description !== undefined) {
      department.description = dto.description?.trim() || null;
    }
    if (dto.isActive !== undefined) {
      department.isActive = dto.isActive;
    }

    return this.departmentRepo.manager.transaction(async (manager) => {
      const saved = await manager.save(department);

      await recordAudit(manager, {
        clinicId,
        actor,
        action: 'department.updated',
        entityType: 'department',
        entityId: id,
        metadata: { before, after: { name: saved.name, isActive: saved.isActive } },
        ipAddress,
      });

      return saved;
    });
  }

  async findOwned(clinicId: string, id: string): Promise<Department> {
    const department = await this.departmentRepo.findOne({ where: { id, clinicId } });
    if (!department) {
      throw new NotFoundException('Department not found');
    }
    return department;
  }

  private async assertNameFree(clinicId: string, name: string, exceptId?: string) {
    const existing = await this.departmentRepo.findOne({ where: { clinicId, name } });
    if (existing && existing.id !== exceptId) {
      throw new ConflictException(`A department named "${name}" already exists`);
    }
  }
}
