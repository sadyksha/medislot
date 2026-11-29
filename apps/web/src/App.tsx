import { Navigate, Route, Routes } from 'react-router-dom';
import type { ReactNode } from 'react';
import { AuthProvider, useAuth } from 'context/AuthContext';
import type { UserRole } from 'types';
import { LoginPage } from 'app/auth/LoginPage';
import { SuperAdminPage } from 'app/super-admin/SuperAdminPage';
import { AdminLayout } from 'app/admin/AdminLayout';
import { ClinicSettingsPage } from 'app/admin/ClinicSettingsPage';
import { DashboardPage } from 'app/admin/dashboard/DashboardPage';
import { DepartmentsPage } from 'app/admin/departments/DepartmentsPage';
import { DoctorsPage } from 'app/admin/doctors/DoctorsPage';
import { DoctorDetailPage } from 'app/admin/doctors/DoctorDetailPage';
import { BookingsPage } from 'app/admin/bookings/BookingsPage';
import { AttendancePage } from 'app/admin/attendance/AttendancePage';
import { CalendarPage } from 'app/admin/calendar/CalendarPage';
import { AuditPage } from 'app/admin/audit/AuditPage';
import { PatientsPage } from 'app/admin/patients/PatientsPage';
import { DoctorPortalPage } from 'app/doctor-portal/DoctorPortalPage';
import { PublicBookingPage } from 'app/public-booking/PublicBookingPage';
import { ManageBookingsPage } from 'app/public-booking/ManageBookingsPage';
import { InvoicesPage } from 'app/admin/invoices/InvoicesPage';
import { EarningsPage } from 'app/admin/earnings/EarningsPage';

/** Where each role lands after sign-in, or when it opens a page it is not allowed to see. */
function homePathFor(role: UserRole): string {
  if (role === 'super_admin') return '/super-admin';
  if (role === 'doctor') return '/doctor';
  return '/admin/settings';
}

function ProtectedRoute({
  allowedRoles,
  children,
}: {
  allowedRoles: UserRole[];
  children: ReactNode;
}) {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg text-[14px] text-ink-muted">
        Loading workspace...
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (!allowedRoles.includes(user.role)) {
    return <Navigate to={homePathFor(user.role)} replace />;
  }

  return <>{children}</>;
}

function PublicOnlyLogin() {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg text-[14px] text-ink-muted">
        Loading...
      </div>
    );
  }

  if (user) {
    return <Navigate to={homePathFor(user.role)} replace />;
  }

  return <LoginPage />;
}

export function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/login" element={<PublicOnlyLogin />} />

        <Route
          path="/super-admin"
          element={
            <ProtectedRoute allowedRoles={['super_admin']}>
              <SuperAdminPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/admin"
          element={
            <ProtectedRoute allowedRoles={['clinic_admin']}>
              <AdminLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<DashboardPage />} />
          <Route path="settings" element={<ClinicSettingsPage />} />
          <Route path="departments" element={<DepartmentsPage />} />
          <Route path="doctors" element={<DoctorsPage />} />
          <Route path="doctors/:doctorId" element={<DoctorDetailPage />} />
          <Route path="bookings" element={<BookingsPage />} />
          <Route path="attendance" element={<AttendancePage />} />
          <Route path="calendar" element={<CalendarPage />} />
          <Route path="audit" element={<AuditPage />} />
          <Route path="patients" element={<PatientsPage />} />
          <Route path="invoices" element={<InvoicesPage />} />
          <Route path="earnings" element={<EarningsPage />} />
        </Route>

        <Route
          path="/doctor"
          element={
            <ProtectedRoute allowedRoles={['doctor']}>
              <DoctorPortalPage />
            </ProtectedRoute>
          }
        />

        {/* Patient-facing booking. No login. Clinic slug is the public identifier. */}
        <Route path="/:slug/book" element={<PublicBookingPage />} />
        <Route path="/:slug/dr/:doctorSlug" element={<PublicBookingPage />} />
        <Route path="/:slug/manage" element={<ManageBookingsPage />} />

        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    </AuthProvider>
  );
}

export default App;
