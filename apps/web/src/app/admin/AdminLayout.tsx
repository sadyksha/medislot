import { useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import {
  Building2,
  CalendarDays,
  ClipboardList,
  History,
  LayoutDashboard,
  LogOut,
  MapPinCheck,
  Menu,
  Receipt,
  Settings,
  Stethoscope,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from 'context/AuthContext';
import { Badge, MediSlotLogo } from 'shared/components';

const NAV_ITEMS = [
  { to: '/admin/dashboard', label: 'Overview', icon: LayoutDashboard, ready: false },
  { to: '/admin/calendar', label: 'Calendar', icon: CalendarDays, ready: true },
  { to: '/admin/bookings', label: 'Appointments', icon: ClipboardList, ready: true },
  { to: '/admin/doctors', label: 'Doctors', icon: Stethoscope, ready: true },
  { to: '/admin/departments', label: 'Departments', icon: Building2, ready: true },
  { to: '/admin/invoices', label: 'Invoices', icon: Receipt, ready: true },
  { to: '/admin/earnings', label: 'Earnings', icon: TrendingUp, ready: true },
  { to: '/admin/patients', label: 'Patients', icon: Users, ready: true },
  { to: '/admin/attendance', label: 'Attendance', icon: MapPinCheck, ready: true },
  { to: '/admin/audit', label: 'Audit trail', icon: History, ready: true },
  { to: '/admin/settings', label: 'Clinic settings', icon: Settings, ready: true },
];

export function AdminLayout() {
  const { user, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const sidebarContent = (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center justify-between border-b border-border px-5">
        <MediSlotLogo />
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded-[7px] p-1 text-ink-muted hover:bg-bg lg:hidden"
          aria-label="Close navigation"
        >
          <X size={18} />
        </button>
      </div>

      {/* Clinic workspace badge */}
      <div className="border-b border-border px-4 py-3.5">
        <div className="rounded-[8px] border border-border bg-surface-subtle px-3 py-2.5">
          <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-ink-muted">
            Workspace
          </p>
          <p className="mt-0.5 truncate text-[14px] font-semibold text-ink">
            {user?.clinic?.name ?? 'Clinic workspace'}
          </p>
          {user?.clinic?.slug && (
            <p className="mt-0.5 truncate text-[12px] text-ink-muted">/{user.clinic.slug}/book</p>
          )}
        </div>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Clinic navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          if (!item.ready) {
            return (
              <div
                key={item.to}
                className="flex items-center justify-between rounded-[7px] px-3 py-2 text-[13px] text-ink-muted"
              >
                <span className="flex items-center gap-2.5">
                  <Icon size={19} className="shrink-0" />
                  <span>{item.label}</span>
                </span>
                <span className="text-[11px] text-disabled">Soon</span>
              </div>
            );
          }

          return (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-2.5 rounded-[7px] px-3 py-2 text-[14px] font-medium transition-colors ${
                  isActive
                    ? 'bg-primary text-white'
                    : 'text-ink-secondary hover:bg-bg hover:text-ink'
                }`
              }
            >
              <Icon size={19} className="shrink-0" />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      <div className="border-t border-border p-3">
        <button
          type="button"
          onClick={() => void logout()}
          className="flex w-full items-center gap-2.5 rounded-[7px] px-3 py-2 text-[13px] font-medium text-ink-secondary transition-colors hover:bg-danger-bg hover:text-danger"
        >
          <LogOut size={17} />
          <span>Sign out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-bg">
      {/* Desktop sidebar (248px) */}
      <aside className="sticky top-0 hidden h-screen w-[248px] shrink-0 border-r border-border bg-surface lg:block">
        {sidebarContent}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 flex bg-ink/40 lg:hidden"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileOpen(false);
          }}
        >
          <aside className="h-full w-[260px] bg-surface shadow-lg">{sidebarContent}</aside>
        </div>
      )}

      {/* Main area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-border bg-surface px-5 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-[7px] p-1.5 text-ink-secondary hover:bg-bg lg:hidden"
              aria-label="Open navigation"
            >
              <Menu size={20} />
            </button>
            <div className="flex items-center gap-2 text-[13px]">
              <span className="font-semibold text-primary">MediSlot</span>
              <span className="text-border-strong">/</span>
              <span className="font-medium text-ink-secondary">
                {user?.clinic?.name ?? 'Clinic Admin'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Badge tone="success">Clinic Admin</Badge>
            <span className="hidden text-[13px] font-medium text-ink sm:inline">
              {user?.fullName}
            </span>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1200px] flex-1 px-5 py-7 lg:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
