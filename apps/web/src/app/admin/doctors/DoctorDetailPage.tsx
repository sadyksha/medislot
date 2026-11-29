import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Save, Trash2 } from 'lucide-react';
import { departmentsApi, doctorsApi, getApiErrorMessage, type DoctorPayload } from 'api';
import type { Department, DoctorProfile } from 'types';
import { Badge, Button, Card, Input } from 'shared/components';
import { DateOverridesPanel } from './DateOverridesPanel';
import { DoctorLoginCard } from './DoctorLoginCard';
import { WeeklyScheduleEditor } from './WeeklyScheduleEditor';

type Feedback = { type: 'success' | 'error'; message: string } | null;

export function DoctorDetailPage() {
  const { doctorId = '' } = useParams();
  const [doctor, setDoctor] = useState<DoctorProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    doctorsApi
      .get(doctorId)
      .then((d) => {
        if (!cancelled) setDoctor(d);
      })
      .catch((err) => {
        if (cancelled) return;
        if ((err as { response?: { status?: number } })?.response?.status === 404) {
          setNotFound(true);
        } else {
          setLoadError(getApiErrorMessage(err, 'Failed to load doctor'));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [doctorId]);

  if (loading) {
    return <p className="py-16 text-center text-[13px] text-ink-muted">Loading doctor...</p>;
  }

  if (notFound || !doctor) {
    return (
      <div className="space-y-4 py-10">
        <Link to="/admin/doctors" className="inline-flex items-center gap-1.5 text-[13px] font-medium text-primary hover:underline">
          <ArrowLeft size={14} /> Back to doctors
        </Link>
        <p className="text-[14px] text-ink-secondary">{loadError ?? 'This doctor could not be found.'}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <Link
          to="/admin/doctors"
          className="inline-flex items-center gap-1.5 text-[13px] font-medium text-primary hover:underline"
        >
          <ArrowLeft size={14} /> Back to doctors
        </Link>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <h1 className="text-[28px] font-semibold tracking-[-0.02em] text-ink">{doctor.fullName}</h1>
          <Badge tone={doctor.isActive ? 'success' : 'neutral'}>{doctor.isActive ? 'Active' : 'Inactive'}</Badge>
        </div>
        <p className="mt-1 text-[14px] text-ink-secondary">
          {doctor.specialty}
          {doctor.department ? ` · ${doctor.department.name}` : ''}
        </p>
      </div>

      <ProfileForm doctor={doctor} onSaved={setDoctor} />
      <DoctorLoginCard doctorId={doctor.id} />
      <WeeklyScheduleEditor doctorId={doctor.id} />
      <DateOverridesPanel doctorId={doctor.id} />
      <RemoveDoctor doctor={doctor} />
    </div>
  );
}

function ProfileForm({
  doctor,
  onSaved,
}: {
  doctor: DoctorProfile;
  onSaved: (doctor: DoctorProfile) => void;
}) {
  const [departments, setDepartments] = useState<Department[]>([]);
  const [fullName, setFullName] = useState(doctor.fullName);
  const [specialty, setSpecialty] = useState(doctor.specialty);
  const [departmentId, setDepartmentId] = useState(doctor.departmentId ?? '');
  const [fee, setFee] = useState(String(doctor.consultationFee));
  const [slotDuration, setSlotDuration] = useState(String(doctor.slotDurationMinutes));
  const [education, setEducation] = useState(doctor.education ?? '');
  const [experienceYears, setExperienceYears] = useState(
    doctor.experienceYears === null ? '' : String(doctor.experienceYears),
  );
  const [bio, setBio] = useState(doctor.bio ?? '');
  const [isActive, setIsActive] = useState(doctor.isActive);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);

  useEffect(() => {
    departmentsApi.list().then(setDepartments).catch(() => setDepartments([]));
  }, []);

  // Keep the select usable when the doctor's current department is inactive.
  const departmentOptions = departments.filter((d) => d.isActive || d.id === doctor.departmentId);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    const payload: DoctorPayload = {
      fullName: fullName.trim(),
      specialty: specialty.trim(),
      departmentId: departmentId || null,
      consultationFee: Number(fee) || 0,
      slotDurationMinutes: Number(slotDuration),
      education: education.trim() || null,
      experienceYears: experienceYears.trim() ? Number(experienceYears) : null,
      bio: bio.trim() || null,
      isActive,
    };
    try {
      const updated = await doctorsApi.update(doctor.id, payload);
      onSaved(updated);
      setFeedback({ type: 'success', message: 'Profile saved.' });
    } catch (err) {
      setFeedback({ type: 'error', message: getApiErrorMessage(err, 'Failed to save profile') });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit}>
      <Card className="p-6">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-[16px] font-semibold text-ink">Profile</h2>
            <p className="mt-0.5 text-[13px] text-ink-secondary">
              Inactive doctors are hidden from public booking. Their existing bookings are kept.
            </p>
          </div>
          <Button type="submit" size="sm" loading={saving} leftIcon={<Save size={14} />}>
            Save profile
          </Button>
        </div>

        {feedback && (
          <div
            role="status"
            className={`mt-4 rounded-[7px] border px-4 py-2.5 text-[13px] ${
              feedback.type === 'success'
                ? 'border-success/20 bg-success-bg text-success'
                : 'border-danger/20 bg-danger-bg text-danger'
            }`}
          >
            {feedback.message}
          </div>
        )}

        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input label="Full name" value={fullName} onChange={(e) => setFullName(e.target.value)} required minLength={2} maxLength={150} />
          <Input label="Specialty" value={specialty} onChange={(e) => setSpecialty(e.target.value)} required minLength={2} maxLength={120} />

          <div className="flex flex-col gap-1.5">
            <label htmlFor="doctor-department" className="text-[13px] font-medium text-ink">
              Department
            </label>
            <select
              id="doctor-department"
              value={departmentId}
              onChange={(e) => setDepartmentId(e.target.value)}
              className="h-[38px] rounded-[7px] border border-border-strong bg-surface px-3 text-[14px] text-ink focus:border-primary focus:outline-none"
            >
              <option value="">No department</option>
              {departmentOptions.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                  {d.isActive ? '' : ' (inactive)'}
                </option>
              ))}
            </select>
          </div>

          <Input label="Consultation fee" type="number" min={0} step="0.01" value={fee} onChange={(e) => setFee(e.target.value)} />
          <Input
            label="Default slot length (min)"
            type="number"
            min={5}
            max={120}
            step={5}
            value={slotDuration}
            onChange={(e) => setSlotDuration(e.target.value)}
            helperText="Used when a weekly interval does not set its own. Multiple of 5."
          />
          <Input label="Education" value={education} onChange={(e) => setEducation(e.target.value)} maxLength={255} />
          <Input
            label="Years of experience"
            type="number"
            min={0}
            max={80}
            value={experienceYears}
            onChange={(e) => setExperienceYears(e.target.value)}
          />
        </div>

        <div className="mt-4 flex flex-col gap-1.5">
          <label htmlFor="doctor-bio" className="text-[13px] font-medium text-ink">
            Bio
          </label>
          <textarea
            id="doctor-bio"
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            maxLength={2000}
            rows={3}
            className="rounded-[7px] border border-border-strong bg-surface px-3 py-2 text-[14px] text-ink focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15"
          />
        </div>

        <label className="mt-4 flex items-center gap-2.5 text-[13px] font-medium text-ink">
          <input
            type="checkbox"
            checked={isActive}
            onChange={(e) => setIsActive(e.target.checked)}
            className="h-4 w-4 rounded border-border-strong accent-primary"
          />
          Accepting bookings (active)
        </label>
      </Card>
    </form>
  );
}

function RemoveDoctor({ doctor }: { doctor: DoctorProfile }) {
  const navigate = useNavigate();
  const [removing, setRemoving] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);

  const handleRemove = async () => {
    if (!window.confirm(`Remove ${doctor.fullName}? They will disappear from the doctor list and public booking.`)) {
      return;
    }
    setRemoving(true);
    setFeedback(null);
    try {
      await doctorsApi.remove(doctor.id);
      navigate('/admin/doctors');
    } catch (err) {
      const count = (err as { response?: { data?: { upcomingBookingsCount?: number } } })?.response?.data
        ?.upcomingBookingsCount;
      setFeedback({
        type: 'error',
        message:
          count !== undefined
            ? `This doctor has ${count} upcoming booking(s). Reschedule or cancel them first, or mark the doctor inactive.`
            : getApiErrorMessage(err, 'Failed to remove doctor'),
      });
      setRemoving(false);
    }
  };

  return (
    <Card className="p-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-[16px] font-semibold text-ink">Remove doctor</h2>
          <p className="mt-0.5 text-[13px] text-ink-secondary">
            Removing is blocked while the doctor has upcoming bookings. Deactivate instead to pause new
            bookings.
          </p>
          {feedback && <p className="mt-2 text-[13px] text-danger">{feedback.message}</p>}
        </div>
        <Button variant="destructive" size="sm" loading={removing} leftIcon={<Trash2 size={14} />} onClick={() => void handleRemove()}>
          Remove doctor
        </Button>
      </div>
    </Card>
  );
}
