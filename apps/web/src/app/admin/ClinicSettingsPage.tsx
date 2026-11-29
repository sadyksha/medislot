import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Copy, LocateFixed, Save } from 'lucide-react';
import { clinicApi } from 'api';
import { useAuth } from 'context/AuthContext';
import type { Clinic } from 'types';
import { Button, Card, Input } from 'shared/components';

const WEEKDAYS = [
  { day: 0, label: 'Sun' },
  { day: 1, label: 'Mon' },
  { day: 2, label: 'Tue' },
  { day: 3, label: 'Wed' },
  { day: 4, label: 'Thu' },
  { day: 5, label: 'Fri' },
  { day: 6, label: 'Sat' },
];

export function ClinicSettingsPage() {
  const { refreshUser } = useAuth();
  const [clinic, setClinic] = useState<Clinic | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [locating, setLocating] = useState(false);
  const [copied, setCopied] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null,
  );

  // Form state
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [timezone, setTimezone] = useState('UTC');
  const [currency, setCurrency] = useState('GBP');
  const [workingDays, setWorkingDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [attendanceRadiusMeters, setAttendanceRadiusMeters] = useState('150');
  const [themePrimaryColor, setThemePrimaryColor] = useState('#017C38');
  const [themeAccentColor, setThemeAccentColor] = useState('#E9ED95');

  useEffect(() => {
    clinicApi
      .getSettings()
      .then((data) => {
        setClinic(data);
        setName(data.name);
        setSlug(data.slug);
        setAddress(data.address ?? '');
        setPhone(data.phone ?? '');
        setTimezone(data.timezone);
        setCurrency(data.currency);
        setWorkingDays(data.workingDays ?? [1, 2, 3, 4, 5]);
        setLatitude(data.latitude ?? '');
        setLongitude(data.longitude ?? '');
        setAttendanceRadiusMeters(String(data.attendanceRadiusMeters ?? 150));
        setThemePrimaryColor(data.themePrimaryColor ?? '#017C38');
        setThemeAccentColor(data.themeAccentColor ?? '#E9ED95');
      })
      .catch(() => {
        setFeedback({ type: 'error', message: 'Failed to load clinic settings.' });
      })
      .finally(() => setLoading(false));
  }, []);

  const toggleDay = (day: number) => {
    setWorkingDays((prev) => {
      if (prev.includes(day)) {
        if (prev.length === 1) return prev; // Keep at least one working day
        return prev.filter((d) => d !== day);
      }
      return [...prev, day].sort((a, b) => a - b);
    });
  };

  const handleUseCurrentLocation = () => {
    if (!navigator.geolocation) {
      setFeedback({ type: 'error', message: 'Geolocation is not supported in this browser.' });
      return;
    }
    setLocating(true);
    setFeedback(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatitude(pos.coords.latitude.toFixed(6));
        setLongitude(pos.coords.longitude.toFixed(6));
        setLocating(false);
      },
      () => {
        setFeedback({
          type: 'error',
          message: 'Could not retrieve your location. Check browser location permissions.',
        });
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);

    try {
      const updated = await clinicApi.updateSettings({
        name: name.trim(),
        slug: slug.trim().toLowerCase(),
        address: address.trim() || null,
        phone: phone.trim() || null,
        timezone: timezone.trim(),
        currency: currency.trim().toUpperCase(),
        workingDays,
        latitude: latitude.trim() ? Number(latitude) : null,
        longitude: longitude.trim() ? Number(longitude) : null,
        attendanceRadiusMeters: Number(attendanceRadiusMeters) || 150,
        themePrimaryColor: themePrimaryColor.trim() || null,
        themeAccentColor: themeAccentColor.trim() || null,
      });
      setClinic(updated);
      setSlug(updated.slug);
      await refreshUser();
      setFeedback({ type: 'success', message: 'Clinic settings saved.' });
    } catch (err) {
      const msg = (err as { response?: { data?: { message?: string | string[] } } })?.response
        ?.data?.message;
      setFeedback({
        type: 'error',
        message: Array.isArray(msg) ? (msg[0] ?? 'Failed to save settings') : (msg ?? 'Failed to save settings'),
      });
    } finally {
      setSaving(false);
    }
  };

  const activeSlug = slug.trim().toLowerCase() || clinic?.slug || '';
  const bookingUrl = activeSlug ? `${window.location.origin}/${activeSlug}/book` : '';

  if (loading) {
    return <div className="py-16 text-center text-[13px] text-ink-muted">Loading clinic settings...</div>;
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-[28px] font-semibold tracking-[-0.02em] text-ink">Clinic settings</h1>
          <p className="mt-1 text-[14px] text-ink-secondary">
            Manage your clinic profile, working days, attendance geofence, and public booking branding.
          </p>
        </div>
        <Button type="submit" loading={saving} leftIcon={<Save size={16} />}>
          Save changes
        </Button>
      </div>

      {feedback && (
        <div
          role="status"
          className={`rounded-[7px] border px-4 py-3 text-[13px] ${
            feedback.type === 'success'
              ? 'border-success/20 bg-success-bg text-success'
              : 'border-danger/20 bg-danger-bg text-danger'
          }`}
        >
          {feedback.message}
        </div>
      )}

      {/* Profile & Public Link */}
      <Card className="p-6">
        <h2 className="text-[16px] font-semibold text-ink">Clinic profile</h2>
        <p className="mt-0.5 text-[13px] text-ink-secondary">
          Shown on your public booking page and appointment confirmation slips.
        </p>

        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input label="Clinic name" value={name} onChange={(e) => setName(e.target.value)} required />

          <Input
            label="Public booking link slug"
            value={slug}
            onChange={(e) => setSlug(e.target.value.toLowerCase())}
            helperText="Lowercase letters, numbers, and hyphens only"
            required
          />

          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <label className="text-[13px] font-medium text-ink">Shareable booking link</label>
            <div className="flex h-[38px] items-center justify-between rounded-[7px] border border-border bg-surface-subtle px-3 text-[13px] text-ink-secondary">
              <span className="truncate">{bookingUrl}</span>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(bookingUrl);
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

          <Input label="Phone number" value={phone} onChange={(e) => setPhone(e.target.value)} />
          <Input label="Address" value={address} onChange={(e) => setAddress(e.target.value)} />
          <Input
            label="Timezone (IANA)"
            helperText="Example: Europe/London, Asia/Kathmandu"
            value={timezone}
            onChange={(e) => setTimezone(e.target.value)}
            required
          />
          <Input
            label="Currency"
            helperText="ISO 4217 code (e.g., GBP, USD, NPR)"
            value={currency}
            onChange={(e) => setCurrency(e.target.value.toUpperCase())}
            required
          />
        </div>

        <div className="mt-5 border-t border-border pt-5">
          <p className="text-[13px] font-medium text-ink">Operating days</p>
          <p className="mt-0.5 text-[12px] text-ink-muted">
            Public booking only offers slots on selected clinic working days.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {WEEKDAYS.map(({ day, label }) => {
              const active = workingDays.includes(day);
              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => toggleDay(day)}
                  className={`h-9 min-w-[56px] rounded-[7px] border px-3 text-[13px] font-medium transition-colors ${
                    active
                      ? 'border-primary bg-primary-light text-primary'
                      : 'border-border-strong bg-surface text-ink-secondary hover:bg-bg'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      </Card>

      {/* Attendance Geofence */}
      <Card className="p-6">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
          <div>
            <h2 className="text-[16px] font-semibold text-ink">Attendance geofence</h2>
            <p className="mt-0.5 text-[13px] text-ink-secondary">
              Doctors must be within this radius of the clinic to record verified check-in and
              check-out attendance.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            loading={locating}
            leftIcon={<LocateFixed size={15} />}
            onClick={handleUseCurrentLocation}
          >
            Use current location
          </Button>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Input
            label="Latitude"
            placeholder="51.507351"
            value={latitude}
            onChange={(e) => setLatitude(e.target.value)}
          />
          <Input
            label="Longitude"
            placeholder="-0.127758"
            value={longitude}
            onChange={(e) => setLongitude(e.target.value)}
          />
          <Input
            label="Allowed radius (meters)"
            type="number"
            min={25}
            max={5000}
            value={attendanceRadiusMeters}
            onChange={(e) => setAttendanceRadiusMeters(e.target.value)}
          />
        </div>
      </Card>

      {/* Brand Theme */}
      <Card className="p-6">
        <h2 className="text-[16px] font-semibold text-ink">Public booking branding</h2>
        <p className="mt-0.5 text-[13px] text-ink-secondary">
          Customize accent colors shown on your clinic’s public booking link.
        </p>

        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex items-end gap-3">
            <div className="flex-1">
              <Input
                label="Primary brand color"
                value={themePrimaryColor}
                onChange={(e) => setThemePrimaryColor(e.target.value)}
                placeholder="#017C38"
              />
            </div>
            <input
              type="color"
              aria-label="Pick primary brand color"
              value={/^#[0-9a-fA-F]{6}$/.test(themePrimaryColor) ? themePrimaryColor : '#017C38'}
              onChange={(e) => setThemePrimaryColor(e.target.value)}
              className="h-[38px] w-11 cursor-pointer rounded-[7px] border border-border-strong bg-surface p-1"
            />
          </div>

          <div className="flex items-end gap-3">
            <div className="flex-1">
              <Input
                label="Accent color"
                value={themeAccentColor}
                onChange={(e) => setThemeAccentColor(e.target.value)}
                placeholder="#E9ED95"
              />
            </div>
            <input
              type="color"
              aria-label="Pick accent color"
              value={/^#[0-9a-fA-F]{6}$/.test(themeAccentColor) ? themeAccentColor : '#E9ED95'}
              onChange={(e) => setThemeAccentColor(e.target.value)}
              className="h-[38px] w-11 cursor-pointer rounded-[7px] border border-border-strong bg-surface p-1"
            />
          </div>
        </div>
      </Card>
    </form>
  );
}
