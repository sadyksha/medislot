import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { KeyRound, RefreshCw } from 'lucide-react';
import { doctorLoginApi, getApiErrorMessage } from 'api';
import type { DoctorLoginStatus } from 'types';
import { Alert, Badge, Button, Card, Input } from 'shared/components';

type Feedback = { type: 'success' | 'danger'; message: string } | null;

// No 0/O/1/l/I so the password can be read out or written down without confusion.
const PASSWORD_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';

function generatePassword(length = 14): string {
  const bytes = new Uint32Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => PASSWORD_ALPHABET[b % PASSWORD_ALPHABET.length]).join('');
}

/**
 * Admin-managed portal login for one doctor. The admin sets the starting password and gives it to
 * the doctor. Reset and disable both sign the doctor out everywhere.
 */
export function DoctorLoginCard({ doctorId }: { doctorId: string }) {
  const [login, setLogin] = useState<DoctorLoginStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [busy, setBusy] = useState(false);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState(() => generatePassword());
  const [newPassword, setNewPassword] = useState(() => generatePassword());

  const load = useCallback(async () => {
    try {
      setLogin(await doctorLoginApi.get(doctorId));
      setLoadError(null);
    } catch (err) {
      setLoadError(getApiErrorMessage(err, 'Failed to load the portal login'));
    } finally {
      setLoading(false);
    }
  }, [doctorId]);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);

  const run = async (action: () => Promise<DoctorLoginStatus>, success: string, after?: () => void) => {
    setBusy(true);
    setFeedback(null);
    try {
      setLogin(await action());
      setFeedback({ type: 'success', message: success });
      after?.();
    } catch (err) {
      setFeedback({ type: 'danger', message: getApiErrorMessage(err, 'Something went wrong') });
    } finally {
      setBusy(false);
    }
  };

  const handleCreate = (e: FormEvent) => {
    e.preventDefault();
    void run(
      () => doctorLoginApi.create(doctorId, { email: email.trim(), password }),
      'Login created. Share the email and password with the doctor now. The password is not shown again.',
      () => {
        setEmail('');
        setPassword(generatePassword());
      },
    );
  };

  const handleReset = (e: FormEvent) => {
    e.preventDefault();
    if (!window.confirm('Set a new password? The doctor will be signed out everywhere.')) return;
    void run(
      () => doctorLoginApi.resetPassword(doctorId, newPassword),
      'Password changed. The doctor has been signed out. Share the new password with them.',
      () => setNewPassword(generatePassword()),
    );
  };

  const handleToggle = () => {
    if (!login) return;
    const next = !login.isActive;
    if (!next && !window.confirm('Disable this login? The doctor will be signed out and cannot sign in until it is enabled.')) {
      return;
    }
    void run(
      () => doctorLoginApi.setActive(doctorId, next),
      next ? 'Login enabled.' : 'Login disabled. The doctor has been signed out.',
    );
  };

  return (
    <Card className="p-6">
      <div className="flex flex-col gap-1">
        <h2 className="text-[16px] font-semibold text-ink">Doctor Portal login</h2>
        <p className="text-[13px] text-ink-secondary">
          Lets the doctor sign in to see their appointments and check in for their shift.
        </p>
      </div>

      {feedback && (
        <div className="mt-4">
          <Alert tone={feedback.type === 'success' ? 'success' : 'danger'}>{feedback.message}</Alert>
        </div>
      )}

      {loading && <p className="mt-4 text-[13px] text-ink-muted">Loading login...</p>}

      {!loading && loadError && (
        <div className="mt-4">
          <Alert tone="danger">{loadError}</Alert>
        </div>
      )}

      {!loading && login && !login.hasLogin && (
        <form onSubmit={handleCreate} className="mt-5 space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Login email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              maxLength={255}
              autoComplete="off"
              helperText="Must not be used by another account."
            />
            <div className="flex flex-col gap-1.5">
              <Input
                label="Starting password"
                type="text"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={10}
                maxLength={72}
                autoComplete="off"
                helperText="At least 10 characters. Shown here so you can copy it."
              />
              <button
                type="button"
                onClick={() => setPassword(generatePassword())}
                className="inline-flex w-fit items-center gap-1.5 text-[13px] font-medium text-primary hover:underline"
              >
                <RefreshCw size={13} /> Generate another
              </button>
            </div>
          </div>
          <Button type="submit" size="sm" loading={busy} leftIcon={<KeyRound size={14} />}>
            Create login
          </Button>
        </form>
      )}

      {!loading && login?.hasLogin && (
        <div className="mt-5 space-y-6">
          <dl className="grid grid-cols-1 gap-4 text-[14px] sm:grid-cols-3">
            <div>
              <dt className="text-[12px] font-medium uppercase tracking-[0.06em] text-ink-muted">Email</dt>
              <dd className="mt-1 break-all font-medium text-ink">{login.email}</dd>
            </div>
            <div>
              <dt className="text-[12px] font-medium uppercase tracking-[0.06em] text-ink-muted">Status</dt>
              <dd className="mt-1">
                <Badge tone={login.isActive ? 'success' : 'neutral'}>
                  {login.isActive ? 'Active' : 'Disabled'}
                </Badge>
              </dd>
            </div>
            <div>
              <dt className="text-[12px] font-medium uppercase tracking-[0.06em] text-ink-muted">Last sign-in</dt>
              <dd className="mt-1 text-ink">
                {login.lastLoginAt ? new Date(login.lastLoginAt).toLocaleString() : 'Never'}
              </dd>
            </div>
          </dl>

          <form onSubmit={handleReset} className="grid grid-cols-1 items-end gap-3 border-t border-border pt-5 sm:grid-cols-[1fr_auto]">
            <div className="flex flex-col gap-1.5">
              <Input
                label="New password"
                type="text"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
                minLength={10}
                maxLength={72}
                autoComplete="off"
                helperText="Setting a new password signs the doctor out everywhere."
              />
              <button
                type="button"
                onClick={() => setNewPassword(generatePassword())}
                className="inline-flex w-fit items-center gap-1.5 text-[13px] font-medium text-primary hover:underline"
              >
                <RefreshCw size={13} /> Generate another
              </button>
            </div>
            <Button type="submit" variant="outline" size="sm" loading={busy}>
              Set new password
            </Button>
          </form>

          <div className="flex flex-col justify-between gap-3 border-t border-border pt-5 sm:flex-row sm:items-center">
            <p className="text-[13px] text-ink-secondary">
              {login.isActive
                ? 'Disabling stops the doctor signing in. Their appointments and history are kept.'
                : 'This login is disabled. The doctor cannot sign in until you enable it.'}
            </p>
            <Button
              variant={login.isActive ? 'destructive' : 'outline'}
              size="sm"
              loading={busy}
              onClick={handleToggle}
            >
              {login.isActive ? 'Disable login' : 'Enable login'}
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}
