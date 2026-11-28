import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Plus, Search } from 'lucide-react';
import { departmentsApi, doctorsApi, getApiErrorMessage } from 'api';
import type { Department, DoctorProfile } from 'types';
import { Badge, Button, Card, Input, Modal } from 'shared/components';

export function DoctorsPage() {
  const navigate = useNavigate();
  const [doctors, setDoctors] = useState<DoctorProfile[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [status, setStatus] = useState<'all' | 'active' | 'inactive'>('all');
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    departmentsApi.list().then(setDepartments).catch(() => setDepartments([]));
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setDoctors(
        await doctorsApi.list({
          q: search.trim() || undefined,
          departmentId: departmentId || undefined,
          status,
        }),
      );
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load doctors'));
    } finally {
      setLoading(false);
    }
  }, [search, departmentId, status]);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 200);
    return () => clearTimeout(timer);
  }, [load]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-[28px] font-semibold tracking-[-0.02em] text-ink">Doctors</h1>
          <p className="mt-1 text-[14px] text-ink-secondary">
            Manage doctor profiles, weekly working hours, and date exceptions.
          </p>
        </div>
        <Button leftIcon={<Plus size={16} />} onClick={() => setAdding(true)}>
          Add doctor
        </Button>
      </div>

      <Card className="p-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-[1fr_200px_160px]">
          <div className="relative">
            <Search
              size={16}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted"
            />
            <input
              aria-label="Search doctors"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name or specialty"
              className="h-[38px] w-full rounded-[7px] border border-border-strong bg-surface pl-9 pr-3 text-[14px] text-ink placeholder:text-ink-muted focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15"
            />
          </div>
          <select
            aria-label="Filter by department"
            value={departmentId}
            onChange={(e) => setDepartmentId(e.target.value)}
            className="h-[38px] rounded-[7px] border border-border-strong bg-surface px-3 text-[14px] text-ink focus:border-primary focus:outline-none"
          >
            <option value="">All departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by status"
            value={status}
            onChange={(e) => setStatus(e.target.value as typeof status)}
            className="h-[38px] rounded-[7px] border border-border-strong bg-surface px-3 text-[14px] text-ink focus:border-primary focus:outline-none"
          >
            <option value="all">All statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </div>
      </Card>

      {error && (
        <div role="alert" className="rounded-[7px] border border-danger/20 bg-danger-bg px-4 py-3 text-[13px] text-danger">
          {error}
        </div>
      )}

      <Card className="overflow-hidden">
        {loading ? (
          <p className="px-6 py-12 text-center text-[13px] text-ink-muted">Loading doctors...</p>
        ) : doctors.length === 0 ? (
          <p className="px-6 py-12 text-center text-[13px] text-ink-muted">
            No doctors match these filters.
          </p>
        ) : (
          <table className="w-full text-left text-[14px]">
            <thead className="border-b border-border bg-surface-subtle text-[12px] font-medium uppercase tracking-[0.04em] text-ink-muted">
              <tr>
                <th className="px-5 py-3">Doctor</th>
                <th className="px-5 py-3">Department</th>
                <th className="px-5 py-3 text-right">Slot length</th>
                <th className="px-5 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {doctors.map((d) => (
                <tr
                  key={d.id}
                  onClick={() => navigate(`/admin/doctors/${d.id}`)}
                  className="cursor-pointer hover:bg-bg/60"
                >
                  <td className="px-5 py-3">
                    <Link
                      to={`/admin/doctors/${d.id}`}
                      onClick={(e) => e.stopPropagation()}
                      className="font-medium text-ink hover:text-primary"
                    >
                      {d.fullName}
                    </Link>
                    <p className="text-[13px] text-ink-muted">{d.specialty}</p>
                  </td>
                  <td className="px-5 py-3 text-ink-secondary">{d.department?.name ?? '—'}</td>
                  <td className="px-5 py-3 text-right tabular-nums text-ink-secondary">
                    {d.slotDurationMinutes} min
                  </td>
                  <td className="px-5 py-3">
                    <Badge tone={d.isActive ? 'success' : 'neutral'}>
                      {d.isActive ? 'Active' : 'Inactive'}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      {adding && (
        <AddDoctorModal
          departments={departments.filter((d) => d.isActive)}
          onClose={() => setAdding(false)}
          onCreated={(doctor) => navigate(`/admin/doctors/${doctor.id}`)}
        />
      )}
    </div>
  );
}

function AddDoctorModal({
  departments,
  onClose,
  onCreated,
}: {
  departments: Department[];
  onClose: () => void;
  onCreated: (doctor: DoctorProfile) => void;
}) {
  const [fullName, setFullName] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [fee, setFee] = useState('');
  const [slotDuration, setSlotDuration] = useState('30');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const doctor = await doctorsApi.create({
        fullName: fullName.trim(),
        specialty: specialty.trim(),
        departmentId: departmentId || null,
        consultationFee: fee.trim() ? Number(fee) : undefined,
        slotDurationMinutes: Number(slotDuration) || 30,
      });
      onCreated(doctor);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to add doctor'));
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={onClose} title="Add doctor" description="You can set working hours right after saving.">
      <form onSubmit={handleSubmit} className="space-y-4">
        <Input label="Full name" value={fullName} onChange={(e) => setFullName(e.target.value)} required minLength={2} maxLength={150} />
        <Input label="Specialty" value={specialty} onChange={(e) => setSpecialty(e.target.value)} required minLength={2} maxLength={120} placeholder="General Physician" />

        <div className="flex flex-col gap-1.5">
          <label htmlFor="add-doctor-department" className="text-[13px] font-medium text-ink">
            Department
          </label>
          <select
            id="add-doctor-department"
            value={departmentId}
            onChange={(e) => setDepartmentId(e.target.value)}
            className="h-[38px] rounded-[7px] border border-border-strong bg-surface px-3 text-[14px] text-ink focus:border-primary focus:outline-none"
          >
            <option value="">No department</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <Input label="Consultation fee" type="number" min={0} step="0.01" value={fee} onChange={(e) => setFee(e.target.value)} />
          <Input
            label="Default slot length (min)"
            type="number"
            min={5}
            max={120}
            step={5}
            value={slotDuration}
            onChange={(e) => setSlotDuration(e.target.value)}
            helperText="Multiple of 5"
          />
        </div>

        {error && <p className="text-[13px] text-danger">{error}</p>}

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={saving}>
            Add doctor
          </Button>
        </div>
      </form>
    </Modal>
  );
}
