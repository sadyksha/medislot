import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Building2,
  CheckCircle2,
  Copy,
  LogOut,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { superAdminApi, type CreateClinicPayload } from 'api';
import { useAuth } from 'context/AuthContext';
import type { Clinic, ClinicStatus } from 'types';
import { Badge, Button, Card, Input, MediSlotLogo, Modal } from 'shared/components';

const STATUS_BADGE: Record<ClinicStatus, { label: string; tone: 'success' | 'info' | 'danger' }> = {
  active: { label: 'Active', tone: 'success' },
  demo: { label: 'Demo', tone: 'info' },
  blocked: { label: 'Blocked', tone: 'danger' },
};

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function getApiError(err: unknown, fallback: string): string {
  const data = (err as { response?: { data?: { message?: string | string[] } } })?.response?.data;
  if (Array.isArray(data?.message)) return data.message[0] ?? fallback;
  if (typeof data?.message === 'string') return data.message;
  return fallback;
}

const INITIAL_FORM: CreateClinicPayload = {
  name: '',
  slug: '',
  status: 'demo',
  address: '',
  phone: '',
  timezone: 'UTC',
  currency: 'GBP',
  adminName: '',
  adminEmail: '',
  adminPassword: '',
};

export function SuperAdminPage() {
  const { user, logout } = useAuth();
  const [clinics, setClinics] = useState<Clinic[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ClinicStatus>('all');
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);

  // Onboard clinic modal
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState<CreateClinicPayload>(INITIAL_FORM);
  const [slugTouched, setSlugTouched] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<Clinic | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const loadClinics = useCallback(async () => {
    try {
      const data = await superAdminApi.listClinics();
      setClinics(data);
      setError(null);
    } catch (err) {
      setError(getApiError(err, 'Failed to load clinics'));
    } finally {
      setLoading(false);
    }
  }, []);

  // Initial load. Written as a promise chain (not a call to loadClinics) so the effect body does
  // not call a state-updating function synchronously. loadClinics is still used after create.
  useEffect(() => {
    superAdminApi
      .listClinics()
      .then((data) => {
        setClinics(data);
        setError(null);
      })
      .catch((err: unknown) => {
        setError(getApiError(err, 'Failed to load clinics'));
      })
      .finally(() => setLoading(false));
  }, []);

  const counts = useMemo(() => {
    return {
      total: clinics.length,
      active: clinics.filter((c) => c.status === 'active').length,
      demo: clinics.filter((c) => c.status === 'demo').length,
      blocked: clinics.filter((c) => c.status === 'blocked').length,
    };
  }, [clinics]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return clinics.filter((c) => {
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (!q) return true;
      return c.name.toLowerCase().includes(q) || c.slug.toLowerCase().includes(q);
    });
  }, [clinics, search, statusFilter]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setCreating(true);

    try {
      await superAdminApi.createClinic({
        ...form,
        address: form.address?.trim() || undefined,
        phone: form.phone?.trim() || undefined,
      });
      setCreateOpen(false);
      setForm(INITIAL_FORM);
      setSlugTouched(false);
      await loadClinics();
    } catch (err) {
      setFormError(getApiError(err, 'Failed to onboard clinic'));
    } finally {
      setCreating(false);
    }
  };

  const handleStatusChange = async (clinic: Clinic, nextStatus: ClinicStatus) => {
    if (clinic.status === nextStatus) return;
    setUpdatingId(clinic.id);
    try {
      const updated = await superAdminApi.updateClinicStatus(clinic.id, nextStatus);
      setClinics((prev) =>
        prev.map((c) => (c.id === clinic.id ? { ...c, status: updated.status } : c)),
      );
    } catch (err) {
      setError(getApiError(err, 'Failed to update status'));
    } finally {
      setUpdatingId(null);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await superAdminApi.deleteClinic(deleteTarget.id);
      setClinics((prev) => prev.filter((c) => c.id !== deleteTarget.id));
      setDeleteTarget(null);
    } catch (err) {
      setError(getApiError(err, 'Failed to delete clinic'));
    } finally {
      setDeleting(false);
    }
  };

  const copyBookingLink = (slug: string) => {
    const url = `${window.location.origin}/${slug}/book`;
    void navigator.clipboard?.writeText(url);
    setCopiedSlug(slug);
    setTimeout(() => setCopiedSlug(null), 1800);
  };

  return (
    <div className="min-h-screen bg-bg">
      {/* Top header */}
      <header className="sticky top-0 z-30 h-16 border-b border-border bg-surface">
        <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between px-6">
          <div className="flex items-center gap-3">
            <MediSlotLogo />
            <span className="h-5 w-px bg-border" aria-hidden />
            <Badge tone="neutral">Super Admin</Badge>
          </div>

          <div className="flex items-center gap-4">
            <div className="hidden text-right sm:block">
              <p className="text-[13px] font-medium text-ink">{user?.fullName}</p>
              <p className="text-[12px] text-ink-muted">{user?.email}</p>
            </div>
            <Button
              variant="outline"
              size="sm"
              leftIcon={<LogOut size={15} />}
              onClick={() => void logout()}
            >
              Sign out
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] space-y-6 px-6 py-7">
        {/* Page header */}
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-[28px] font-semibold tracking-[-0.02em] text-ink">
              Platform clinics
            </h1>
            <p className="mt-1 text-[14px] text-ink-secondary">
              Onboard clinics, provision admin accounts, and manage tenant lifecycle status.
            </p>
          </div>
          <Button
            leftIcon={<Plus size={16} />}
            onClick={() => {
              setForm(INITIAL_FORM);
              setSlugTouched(false);
              setFormError(null);
              setCreateOpen(true);
            }}
          >
            Onboard clinic
          </Button>
        </div>

        {/* KPI strip */}
        <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[
            { label: 'Total clinics', value: counts.total, meta: 'All tenants' },
            { label: 'Active', value: counts.active, meta: 'Live clinics' },
            { label: 'Demo', value: counts.demo, meta: 'Trial workspaces' },
            { label: 'Blocked', value: counts.blocked, meta: 'Access suspended' },
          ].map((kpi) => (
            <Card key={kpi.label} className="p-5">
              <p className="text-[12px] font-medium text-ink-muted">{kpi.label}</p>
              <p className="tabular-nums mt-2 text-[28px] font-semibold leading-none text-ink">
                {kpi.value}
              </p>
              <p className="mt-2 text-[12px] text-ink-secondary">{kpi.meta}</p>
            </Card>
          ))}
        </section>

        {error && (
          <div
            role="alert"
            className="rounded-[7px] border border-danger/20 bg-danger-bg px-4 py-3 text-[13px] text-danger"
          >
            {error}
          </div>
        )}

        {/* Directory card */}
        <Card>
          <div className="flex flex-col gap-3 border-b border-border px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full sm:max-w-xs">
              <Search
                size={16}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by clinic name or slug..."
                className="h-[36px] w-full rounded-[7px] border border-border-strong bg-surface pl-9 pr-3 text-[13px] text-ink placeholder:text-ink-muted focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15"
              />
            </div>

            <div className="flex items-center gap-1.5">
              {(['all', 'active', 'demo', 'blocked'] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setStatusFilter(status)}
                  className={`rounded-[7px] px-3 py-1.5 text-[13px] font-medium capitalize transition-colors ${
                    statusFilter === status
                      ? 'bg-primary-light text-primary'
                      : 'text-ink-secondary hover:bg-bg hover:text-ink'
                  }`}
                >
                  {status}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="px-6 py-14 text-center text-[13px] text-ink-muted">
              Loading clinics...
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center px-6 py-14 text-center">
              <Building2 size={32} className="text-ink-muted" />
              <p className="mt-3 text-[15px] font-medium text-ink">
                {clinics.length === 0 ? 'No clinics onboarded yet' : 'No clinics match your filter'}
              </p>
              <p className="mt-1 text-[13px] text-ink-secondary">
                {clinics.length === 0
                  ? 'Create your first clinic workspace and initial admin account to get started.'
                  : 'Try clearing the search query or switching the status filter.'}
              </p>
              {clinics.length === 0 && (
                <Button
                  className="mt-4"
                  size="sm"
                  leftIcon={<Plus size={15} />}
                  onClick={() => setCreateOpen(true)}
                >
                  Onboard clinic
                </Button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-border bg-surface-subtle text-[12px] font-medium text-ink-muted">
                    <th className="px-5 py-3">Clinic</th>
                    <th className="px-5 py-3">Booking link</th>
                    <th className="px-5 py-3">Timezone / Currency</th>
                    <th className="px-5 py-3 text-right">Doctors</th>
                    <th className="px-5 py-3 text-right">Bookings</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border text-[13px]">
                  {filtered.map((clinic) => {
                    const badge = STATUS_BADGE[clinic.status];
                    return (
                      <tr key={clinic.id} className="hover:bg-surface-subtle">
                        <td className="px-5 py-3.5">
                          <p className="font-medium text-ink">{clinic.name}</p>
                          {clinic.address && (
                            <p className="text-[12px] text-ink-muted">{clinic.address}</p>
                          )}
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="inline-flex items-center gap-2">
                            <code className="rounded-[4px] bg-bg px-2 py-0.5 text-[12px] text-ink-secondary">
                              /{clinic.slug}/book
                            </code>
                            <button
                              type="button"
                              onClick={() => copyBookingLink(clinic.slug)}
                              className="text-ink-muted hover:text-primary"
                              title="Copy public booking link"
                            >
                              {copiedSlug === clinic.slug ? (
                                <CheckCircle2 size={14} className="text-success" />
                              ) : (
                                <Copy size={14} />
                              )}
                            </button>
                          </div>
                        </td>
                        <td className="px-5 py-3.5 text-ink-secondary">
                          <span>{clinic.timezone}</span>
                          <span className="mx-1.5 text-border-strong">·</span>
                          <span>{clinic.currency}</span>
                        </td>
                        <td className="tabular-nums px-5 py-3.5 text-right font-medium text-ink">
                          {clinic.metrics?.doctorsCount ?? 0}
                        </td>
                        <td className="tabular-nums px-5 py-3.5 text-right font-medium text-ink">
                          {clinic.metrics?.bookingsCount ?? 0}
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-2">
                            <Badge tone={badge.tone}>{badge.label}</Badge>
                            <select
                              aria-label={`Change status for ${clinic.name}`}
                              value={clinic.status}
                              disabled={updatingId === clinic.id}
                              onChange={(e) =>
                                void handleStatusChange(clinic, e.target.value as ClinicStatus)
                              }
                              className="h-7 rounded-[5px] border border-border-strong bg-surface px-2 text-[12px] text-ink focus:border-primary focus:outline-none"
                            >
                              <option value="demo">Demo</option>
                              <option value="active">Active</option>
                              <option value="blocked">Blocked</option>
                            </select>
                          </div>
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setDeleteTarget(clinic)}
                            aria-label={`Delete ${clinic.name}`}
                            className="text-danger hover:bg-danger-bg hover:text-danger"
                          >
                            <Trash2 size={15} />
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </main>

      {/* Onboard clinic modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Onboard new clinic"
        description="Provision an isolated clinic workspace and its initial Clinic Admin login."
        maxWidthClass="max-w-xl"
      >
        {formError && (
          <div
            role="alert"
            className="mb-4 rounded-[7px] border border-danger/20 bg-danger-bg px-3.5 py-2.5 text-[13px] text-danger"
          >
            {formError}
          </div>
        )}

        <form onSubmit={handleCreate} className="space-y-5">
          <div className="space-y-3.5">
            <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
              Clinic details
            </p>
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <Input
                label="Clinic name"
                placeholder="CarePlus Clinic"
                value={form.name}
                onChange={(e) => {
                  const name = e.target.value;
                  setForm((prev) => ({
                    ...prev,
                    name,
                    slug: slugTouched ? prev.slug : slugify(name),
                  }));
                }}
                required
              />
              <Input
                label="Booking slug"
                placeholder="careplus"
                helperText="Used for /:slug/book"
                value={form.slug}
                onChange={(e) => {
                  setSlugTouched(true);
                  setForm((prev) => ({ ...prev, slug: slugify(e.target.value) }));
                }}
                required
              />
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <Input
                label="Phone"
                placeholder="+44 20 7946 0958"
                value={form.phone ?? ''}
                onChange={(e) => setForm((prev) => ({ ...prev, phone: e.target.value }))}
              />
              <Input
                label="Timezone"
                placeholder="Europe/London"
                value={form.timezone ?? 'UTC'}
                onChange={(e) => setForm((prev) => ({ ...prev, timezone: e.target.value }))}
              />
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <Input
                  label="Address"
                  placeholder="45 High Street, London"
                  value={form.address ?? ''}
                  onChange={(e) => setForm((prev) => ({ ...prev, address: e.target.value }))}
                />
              </div>
              <Input
                label="Currency"
                placeholder="GBP"
                value={form.currency ?? 'GBP'}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, currency: e.target.value.toUpperCase() }))
                }
              />
            </div>
          </div>

          <div className="space-y-3.5 border-t border-border pt-4">
            <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
              Initial Clinic Admin account
            </p>
            <Input
              label="Admin full name"
              placeholder="Dr. Sarah Jenkins"
              value={form.adminName}
              onChange={(e) => setForm((prev) => ({ ...prev, adminName: e.target.value }))}
              required
            />
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <Input
                label="Admin email"
                type="email"
                placeholder="admin@careplus.com"
                value={form.adminEmail}
                onChange={(e) => setForm((prev) => ({ ...prev, adminEmail: e.target.value }))}
                required
              />
              <Input
                label="Temporary password"
                type="password"
                placeholder="Min. 8 characters"
                minLength={8}
                value={form.adminPassword}
                onChange={(e) => setForm((prev) => ({ ...prev, adminPassword: e.target.value }))}
                required
              />
            </div>
          </div>

          <div className="flex justify-end gap-2.5 border-t border-border pt-4">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={creating}>
              Create clinic
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete confirmation modal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Remove clinic?"
        description="This soft-deletes the clinic workspace and prevents its users from signing in."
        maxWidthClass="max-w-md"
      >
        <p className="text-[14px] text-ink-secondary">
          Are you sure you want to remove{' '}
          <strong className="font-semibold text-ink">{deleteTarget?.name}</strong>? Historical
          records remain preserved in the database.
        </p>
        <div className="mt-6 flex justify-end gap-2.5">
          <Button variant="outline" onClick={() => setDeleteTarget(null)}>
            Cancel
          </Button>
          <Button variant="destructive" loading={deleting} onClick={() => void handleDelete()}>
            Remove clinic
          </Button>
        </div>
      </Modal>
    </div>
  );
}
