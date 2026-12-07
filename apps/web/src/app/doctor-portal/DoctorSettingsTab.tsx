import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Copy, KeyRound, Save } from 'lucide-react';
import { authApi, doctorPortalApi, getApiErrorMessage, type DoctorPortalProfile } from 'api';
import { formatAmount } from 'app/admin/billing/format';
import { Alert, Button, Card, Input } from 'shared/components';

export function DoctorSettingsTab() {
  const [profile, setProfile] = useState<DoctorPortalProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Profile form
  const [education, setEducation] = useState('');
  const [experienceYears, setExperienceYears] = useState('');
  const [bio, setBio] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileFeedback, setProfileFeedback] = useState<{
    type: 'success' | 'danger';
    message: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  // Password form
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordFeedback, setPasswordFeedback] = useState<{
    type: 'success' | 'danger';
    message: string;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    doctorPortalApi
      .getProfile()
      .then((data) => {
        if (cancelled) return;
        setProfile(data);
        setEducation(data.education ?? '');
        setExperienceYears(data.experienceYears !== null ? String(data.experienceYears) : '');
        setBio(data.bio ?? '');
        setLoadError(null);
      })
      .catch((err: unknown) => {
        if (!cancelled) setLoadError(getApiErrorMessage(err, 'Could not load your profile.'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleProfileSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileFeedback(null);
    try {
      const parsedExp = experienceYears.trim() === '' ? null : Number(experienceYears);
      const updated = await doctorPortalApi.updateProfile({
        education: education.trim() || null,
        experienceYears: parsedExp,
        bio: bio.trim() || null,
      });
      setProfile(updated);
      setProfileFeedback({ type: 'success', message: 'Public profile saved.' });
    } catch (err) {
      setProfileFeedback({
        type: 'danger',
        message: getApiErrorMessage(err, 'Could not save profile changes.'),
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePasswordSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setPasswordFeedback(null);

    if (newPassword.length < 8) {
      setPasswordFeedback({
        type: 'danger',
        message: 'New password must be at least 8 characters.',
      });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordFeedback({
        type: 'danger',
        message: 'New password and confirmation do not match.',
      });
      return;
    }

    setSavingPassword(true);
    try {
      await authApi.changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordFeedback({
        type: 'success',
        message: 'Password updated. Other active sessions have been signed out.',
      });
    } catch (err) {
      setPasswordFeedback({
        type: 'danger',
        message: getApiErrorMessage(err, 'Could not change password.'),
      });
    } finally {
      setSavingPassword(false);
    }
  };

  const directBookingUrl = profile
    ? `${window.location.origin}/${profile.clinic.slug}/dr/${profile.slug}`
    : '';

  if (loading) {
    return (
      <Card className="px-5 py-12 text-center text-[13px] text-ink-muted">
        Loading your settings...
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {loadError && <Alert tone="danger">{loadError}</Alert>}

      {profile && (
        <Card className="p-6">
          <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-[16px] font-semibold text-ink">Public profile &amp; booking link</h2>
              <p className="mt-0.5 text-[13px] text-ink-secondary">
                Patients see these details when booking with you online.
              </p>
            </div>
          </div>

          {/* Read-only clinic-managed details */}
          <dl className="mt-5 grid grid-cols-1 gap-4 rounded-[9px] border border-border bg-surface-subtle p-4 text-[13px] sm:grid-cols-4">
            <div>
              <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                Specialty
              </dt>
              <dd className="mt-1 font-medium text-ink">{profile.specialty}</dd>
            </div>
            <div>
              <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                Department
              </dt>
              <dd className="mt-1 font-medium text-ink">{profile.department?.name ?? '—'}</dd>
            </div>
            <div>
              <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                Consultation fee
              </dt>
              <dd className="mt-1 font-medium text-ink">
                {formatAmount(profile.consultationFee, profile.clinic.currency)}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                Slot duration
              </dt>
              <dd className="mt-1 font-medium text-ink">{profile.slotDurationMinutes} mins</dd>
            </div>
          </dl>

          {/* Direct booking link */}
          <div className="mt-5 flex flex-col gap-1.5">
            <label className="text-[13px] font-medium text-ink">Direct patient booking link</label>
            <div className="flex h-[38px] items-center justify-between rounded-[7px] border border-border bg-surface-subtle px-3 text-[13px] text-ink-secondary">
              <span className="truncate">{directBookingUrl}</span>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(directBookingUrl);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1800);
                }}
                className="ml-2 inline-flex shrink-0 items-center gap-1 text-[12px] font-medium text-primary hover:underline"
              >
                {copied ? <CheckCircle2 size={14} /> : <Copy size={14} />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>

          <form onSubmit={handleProfileSubmit} className="mt-5 space-y-4">
            {profileFeedback && (
              <Alert tone={profileFeedback.type === 'success' ? 'success' : 'danger'}>
                {profileFeedback.message}
              </Alert>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input
                label="Education / Qualifications"
                placeholder="e.g. MBBS, MD (Cardiology)"
                value={education}
                onChange={(e) => setEducation(e.target.value)}
                maxLength={255}
              />
              <Input
                label="Years of experience"
                type="number"
                min={0}
                max={70}
                placeholder="e.g. 8"
                value={experienceYears}
                onChange={(e) => setExperienceYears(e.target.value)}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="doctor-bio" className="text-[13px] font-medium text-ink">
                Short bio
              </label>
              <textarea
                id="doctor-bio"
                rows={3}
                maxLength={1500}
                placeholder="Brief background shown to patients when choosing a doctor..."
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                className="w-full rounded-[7px] border border-border bg-surface px-3 py-2 text-[14px] text-ink placeholder:text-ink-muted focus:border-primary focus:outline-none"
              />
            </div>

            <div>
              <Button type="submit" loading={savingProfile} leftIcon={<Save size={15} />}>
                Save profile
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* Change password card */}
      <Card className="p-6">
        <div className="flex items-center gap-2">
          <KeyRound size={17} className="text-ink-muted" />
          <h2 className="text-[16px] font-semibold text-ink">Change password</h2>
        </div>
        <p className="mt-0.5 text-[13px] text-ink-secondary">
          Use a strong password of at least 8 characters. Changing it signs out your other sessions.
        </p>

        <form onSubmit={handlePasswordSubmit} className="mt-5 max-w-[420px] space-y-4">
          {passwordFeedback && (
            <Alert tone={passwordFeedback.type === 'success' ? 'success' : 'danger'}>
              {passwordFeedback.message}
            </Alert>
          )}

          <Input
            label="Current password"
            type="password"
            autoComplete="current-password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            required
          />
          <Input
            label="New password"
            type="password"
            autoComplete="new-password"
            helperText="Minimum 8 characters"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            required
          />
          <Input
            label="Confirm new password"
            type="password"
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            required
          />

          <Button type="submit" loading={savingPassword} leftIcon={<KeyRound size={15} />}>
            Update password
          </Button>
        </form>
      </Card>
    </div>
  );
}
