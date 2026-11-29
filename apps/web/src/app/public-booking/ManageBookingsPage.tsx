import { Navigate, useParams } from 'react-router-dom';

/**
 * Legacy /:slug/manage route — redirects straight to the unified public booking page's
 * reference-based Manage Booking tab (no OTP flow in the UI).
 */
export function ManageBookingsPage() {
  const { slug = '' } = useParams();
  return <Navigate to={`/${encodeURIComponent(slug)}/book?tab=manage`} replace />;
}
