import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarCheck, MapPin, ShieldCheck } from 'lucide-react';
import { useAuth } from 'context/AuthContext';
import { Button, Input, MediSlotLogo } from 'shared/components';

function extractErrorMessage(err: unknown): string {
  const data = (err as { response?: { data?: { message?: string | string[] } } })?.response?.data;
  if (Array.isArray(data?.message)) return data.message[0] ?? 'Sign in failed';
  if (typeof data?.message === 'string') return data.message;
  return 'Invalid email or password';
}

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const user = await login(email.trim(), password);
      if (user.role === 'super_admin') {
        navigate('/super-admin', { replace: true });
      } else if (user.role === 'doctor') {
        navigate('/doctor', { replace: true });
      } else {
        navigate('/admin/settings', { replace: true });
      }
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid min-h-screen grid-cols-1 bg-bg lg:grid-cols-12">
      {/* Left brand column */}
      <aside className="hidden flex-col justify-between bg-primary p-10 text-white lg:col-span-5 lg:flex xl:p-14">
        <MediSlotLogo inverted />

        <div className="max-w-md space-y-6">
          <div className="space-y-3">
            <p className="text-[12px] font-medium uppercase tracking-[0.08em] text-accent">
              Clinic management platform
            </p>
            <h1 className="text-[32px] font-semibold leading-[1.2] tracking-[-0.02em] text-white">
              Better scheduling. Better care.
            </h1>
            <p className="text-[14px] leading-relaxed text-white/80">
              Manage doctors, recurring schedules, clinic attendance, and online patient
              appointments in one calm, isolated workspace.
            </p>
          </div>

          <ul className="space-y-3.5 border-t border-white/15 pt-6 text-[13px] text-white/85">
            <li className="flex items-start gap-3">
              <ShieldCheck size={18} className="mt-0.5 shrink-0 text-accent" />
              <span>Strict multi-tenant isolation for every clinic workspace</span>
            </li>
            <li className="flex items-start gap-3">
              <CalendarCheck size={18} className="mt-0.5 shrink-0 text-accent" />
              <span>Live slot availability with double-booking prevention</span>
            </li>
            <li className="flex items-start gap-3">
              <MapPin size={18} className="mt-0.5 shrink-0 text-accent" />
              <span>Geolocation-verified doctor check-in and clinic attendance</span>
            </li>
          </ul>
        </div>

        <p className="text-[12px] text-white/60">
          © {new Date().getFullYear()} MediSlot. Multi-tenant clinic platform.
        </p>
      </aside>

      {/* Right form column */}
      <main className="flex items-center justify-center px-5 py-12 lg:col-span-7">
        <div className="w-full max-w-[400px]">
          <div className="mb-8 lg:hidden">
            <MediSlotLogo />
          </div>

          <div className="rounded-[14px] border border-border bg-surface p-7 sm:p-8">
            <div className="mb-6">
              <h2 className="text-[22px] font-semibold tracking-[-0.015em] text-ink">
                Sign in to MediSlot
              </h2>
              <p className="mt-1 text-[13px] text-ink-secondary">
                Enter your portal credentials to continue.
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="mb-5 rounded-[7px] border border-danger/20 bg-danger-bg px-3.5 py-2.5 text-[13px] text-danger"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <Input
                label="Email address"
                type="email"
                autoComplete="email"
                placeholder="name@clinic.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />

              <Input
                label="Password"
                type="password"
                autoComplete="current-password"
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />

              <div className="pt-1">
                <Button type="submit" size="lg" loading={submitting} className="w-full">
                  Sign in
                </Button>
              </div>
            </form>
          </div>

          <p className="mt-5 text-center text-[12px] text-ink-muted">
            Super Admins, Clinic Admins, and Doctors sign in using the same portal.
          </p>
        </div>
      </main>
    </div>
  );
}
