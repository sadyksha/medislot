import { useEffect, useState, type FormEvent } from 'react';
import { invoicesApi, getApiErrorMessage } from 'api';
import { downloadInvoiceReceiptPdf } from '../../../lib/pdf';
import {
  PAYMENT_METHOD_LABELS,
  type BillableBooking,
  type BillableBookingsResponse,
  type Invoice,
  type PaymentMethod,
  type PaymentStatus,
} from 'types';
import { Badge, Button, Card, Input, Modal } from 'shared/components';
import { formatAmount, formatDateTime } from '../billing/format';

type Feedback = { type: 'success' | 'error'; message: string } | null;
type StatusFilter = 'all' | 'unpaid' | 'paid';

const INVOICE_STATUS: Record<PaymentStatus, { tone: 'success' | 'warning' | 'neutral'; label: string }> = {
  unpaid: { tone: 'warning', label: 'Unpaid' },
  paid: { tone: 'success', label: 'Paid' },
  refunded: { tone: 'neutral', label: 'Refunded' },
};

const BOOKING_STATUS_LABEL: Record<string, string> = {
  confirmed: 'Confirmed',
  arrived: 'Arrived',
  in_session: 'In session',
  completed: 'Completed',
  no_show: 'No-show',
};

export function InvoicesPage() {
  // Day-scoped bookings. An empty `day` means the server's default, which is today in the clinic timezone.
  const [day, setDay] = useState('');
  const [schedule, setSchedule] = useState<BillableBookingsResponse | null>(null);
  const [scheduleLoading, setScheduleLoading] = useState(true);

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [invoicesLoading, setInvoicesLoading] = useState(true);

  const [refreshKey, setRefreshKey] = useState(0);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [invoicing, setInvoicing] = useState<BillableBooking | null>(null);

  useEffect(() => {
    invoicesApi
      .billableBookings(day || undefined)
      .then(setSchedule)
      .catch((err) =>
        setFeedback({ type: 'error', message: getApiErrorMessage(err, 'Could not load bookings for this day') }),
      )
      .finally(() => setScheduleLoading(false));
  }, [day, refreshKey]);

  useEffect(() => {
    invoicesApi
      .list(statusFilter === 'all' ? {} : { paymentStatus: statusFilter })
      .then(setInvoices)
      .catch((err) => setFeedback({ type: 'error', message: getApiErrorMessage(err, 'Could not load invoices') }))
      .finally(() => setInvoicesLoading(false));
  }, [statusFilter, refreshKey]);

  const refresh = () => setRefreshKey((k) => k + 1);
  const reportError = (err: unknown, fallback: string) =>
    setFeedback({ type: 'error', message: getApiErrorMessage(err, fallback) });
  const currency = schedule?.currency ?? 'GBP';
  const shownDay = day || schedule?.date || '';

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[28px] font-semibold tracking-[-0.02em] text-ink">Invoices</h1>
        <p className="mt-1 text-[14px] text-ink-secondary">
          Issue a receipt for each booking, then record payment. Each invoice keeps the fee from the time it was
          issued.
        </p>
      </div>

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`flex items-start justify-between gap-3 rounded-[7px] border px-4 py-3 text-[13px] ${
            feedback.type === 'success'
              ? 'border-success/20 bg-success-bg text-success'
              : 'border-danger/20 bg-danger-bg text-danger'
          }`}
        >
          <span>{feedback.message}</span>
          <button type="button" onClick={() => setFeedback(null)} className="shrink-0 underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Bookings for the day */}
      <section className="space-y-3">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
          <div>
            <h2 className="text-[18px] font-semibold text-ink">Bookings</h2>
            <p className="text-[13px] text-ink-secondary">Cancelled bookings are hidden.</p>
          </div>
          <div className="w-full sm:w-[200px]">
            <Input
              label="Day"
              type="date"
              value={shownDay}
              onChange={(e) => {
                setScheduleLoading(true);
                setDay(e.target.value);
              }}
            />
          </div>
        </div>

        <Card className="overflow-hidden">
          {scheduleLoading && !schedule ? (
            <p className="px-6 py-12 text-center text-[13px] text-ink-muted">Loading bookings...</p>
          ) : !schedule || schedule.bookings.length === 0 ? (
            <p className="px-6 py-12 text-center text-[13px] text-ink-muted">No bookings on this day.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-[13px]">
                <thead className="border-b border-border bg-surface-subtle text-ink-muted">
                  <tr>
                    <th className="px-4 py-3 font-medium">Time</th>
                    <th className="px-4 py-3 font-medium">Patient</th>
                    <th className="px-4 py-3 font-medium">Doctor</th>
                    <th className="px-4 py-3 text-right font-medium">Fee</th>
                    <th className="px-4 py-3 font-medium">Visit</th>
                    <th className="px-4 py-3 text-right font-medium">Invoice</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {schedule.bookings.map((b) => (
                    <tr key={b.bookingId}>
                      <td className="whitespace-nowrap px-4 py-3 tabular-nums text-ink">
                        {b.startTime}–{b.endTime}
                      </td>
                      <td className="px-4 py-3 text-ink">{b.patient.fullName}</td>
                      <td className="px-4 py-3 text-ink-secondary">{b.doctor.fullName}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-ink">
                        {formatAmount(b.consultationFee, currency)}
                      </td>
                      <td className="px-4 py-3 text-ink-secondary">{BOOKING_STATUS_LABEL[b.status] ?? b.status}</td>
                      <td className="px-4 py-3 text-right">
                        {b.invoice ? (
                          <span className="inline-flex items-center gap-2">
                            <span className="font-medium tabular-nums text-ink">{b.invoice.invoiceNumber}</span>
                            <Badge tone={INVOICE_STATUS[b.invoice.paymentStatus].tone}>
                              {INVOICE_STATUS[b.invoice.paymentStatus].label}
                            </Badge>
                          </span>
                        ) : b.billable ? (
                          <Button size="sm" variant="outline" onClick={() => setInvoicing(b)}>
                            Create invoice
                          </Button>
                        ) : (
                          <span className="text-ink-muted">Not billable</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </section>

      {/* Invoice list */}
      <section className="space-y-3">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <h2 className="text-[18px] font-semibold text-ink">All invoices</h2>
          <div role="group" aria-label="Filter by payment status" className="flex gap-1 rounded-[7px] bg-surface-subtle p-1">
            {(['all', 'unpaid', 'paid'] as StatusFilter[]).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={statusFilter === value}
                onClick={() => {
                  setInvoicesLoading(true);
                  setStatusFilter(value);
                }}
                className={`rounded-[5px] px-3 py-1.5 text-[13px] font-medium capitalize transition-colors ${
                  statusFilter === value ? 'bg-surface text-ink shadow-sm' : 'text-ink-secondary hover:text-ink'
                }`}
              >
                {value === 'all' ? 'All' : value}
              </button>
            ))}
          </div>
        </div>

        <Card className="overflow-hidden">
          {invoicesLoading && invoices.length === 0 ? (
            <p className="px-6 py-12 text-center text-[13px] text-ink-muted">Loading invoices...</p>
          ) : invoices.length === 0 ? (
            <p className="px-6 py-12 text-center text-[13px] text-ink-muted">No invoices yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-[13px]">
                <thead className="border-b border-border bg-surface-subtle text-ink-muted">
                  <tr>
                    <th className="px-4 py-3 font-medium">Invoice</th>
                    <th className="px-4 py-3 font-medium">Issued</th>
                    <th className="px-4 py-3 font-medium">Patient</th>
                    <th className="px-4 py-3 font-medium">Doctor</th>
                    <th className="px-4 py-3 text-right font-medium">Total</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 text-right font-medium">Payment</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {invoices.map((inv) => (
                    <tr key={inv.id}>
                      <td className="whitespace-nowrap px-4 py-3">
                        <p className="font-medium tabular-nums text-ink">{inv.invoiceNumber}</p>
                        {inv.additionalChargesNote && (
                          <p className="text-[12px] text-ink-muted">{inv.additionalChargesNote}</p>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-ink-secondary">{formatDateTime(inv.createdAt)}</td>
                      <td className="px-4 py-3 text-ink">{inv.patient.fullName}</td>
                      <td className="px-4 py-3 text-ink-secondary">{inv.doctor.fullName}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-ink">
                        {formatAmount(inv.totalAmount, inv.currency)}
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={INVOICE_STATUS[inv.paymentStatus].tone}>
                          {INVOICE_STATUS[inv.paymentStatus].label}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          {inv.paymentStatus === 'unpaid' ? (
                            <MarkPaidControl
                              invoice={inv}
                              onPaid={(updated) => {
                                setFeedback({
                                  type: 'success',
                                  message: `${updated.invoiceNumber} marked as paid.`,
                                });
                                refresh();
                              }}
                              onError={(err) => reportError(err, 'Could not record payment')}
                            />
                          ) : inv.paymentMethod && inv.paidAt ? (
                            <span className="text-[12px] text-ink-secondary">
                              {PAYMENT_METHOD_LABELS[inv.paymentMethod]} · {formatDateTime(inv.paidAt)}
                            </span>
                          ) : (
                            <span className="text-ink-muted">—</span>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              downloadInvoiceReceiptPdf({
                                invoiceNumber: inv.invoiceNumber,
                                clinicName: 'MediSlot Clinic',
                                bookingReference: inv.bookingId.slice(0, 8).toUpperCase(),
                                bookingDate: inv.createdAt.slice(0, 10),
                                patientName: inv.patient.fullName,
                                doctorName: inv.doctor.fullName,
                                consultationFee: inv.consultationFee,
                                additionalCharges: inv.additionalCharges,
                                additionalChargesNote: inv.additionalChargesNote,
                                totalAmount: inv.totalAmount,
                                currency: inv.currency,
                                paymentStatus: inv.paymentStatus,
                                paymentMethod: inv.paymentMethod,
                                paidAt: inv.paidAt,
                              })
                            }
                            className="text-[12px] font-medium text-primary hover:underline"
                          >
                            PDF
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </section>

      {invoicing && (
        <CreateInvoiceModal
          booking={invoicing}
          currency={currency}
          onClose={() => setInvoicing(null)}
          onCreated={(created) => {
            setInvoicing(null);
            setFeedback({ type: 'success', message: `Invoice ${created.invoiceNumber} issued.` });
            refresh();
          }}
        />
      )}
    </div>
  );
}

function MarkPaidControl({
  invoice,
  onPaid,
  onError,
}: {
  invoice: Invoice;
  onPaid: (invoice: Invoice) => void;
  onError: (err: unknown) => void;
}) {
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [saving, setSaving] = useState(false);

  const submit = () => {
    setSaving(true);
    invoicesApi
      .markPaid(invoice.id, method)
      .then(onPaid)
      .catch(onError)
      .finally(() => setSaving(false));
  };

  return (
    <div className="inline-flex items-center gap-2">
      <select
        aria-label={`Payment method for ${invoice.invoiceNumber}`}
        value={method}
        onChange={(e) => setMethod(e.target.value as PaymentMethod)}
        className="h-8 rounded-[7px] border border-border-strong bg-surface px-2 text-[13px] text-ink"
      >
        {(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map((value) => (
          <option key={value} value={value}>
            {PAYMENT_METHOD_LABELS[value]}
          </option>
        ))}
      </select>
      <Button size="sm" loading={saving} onClick={submit}>
        Mark paid
      </Button>
    </div>
  );
}

function CreateInvoiceModal({
  booking,
  currency,
  onClose,
  onCreated,
}: {
  booking: BillableBooking;
  currency: string;
  onClose: () => void;
  onCreated: (invoice: Invoice) => void;
}) {
  const [additional, setAdditional] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const trimmed = additional.trim();
  const extra = trimmed === '' ? 0 : Number(trimmed);
  const extraValid = trimmed === '' || (/^\d+(\.\d{1,2})?$/.test(trimmed) && extra <= 99999.99);
  const total = Number(booking.consultationFee) + (extraValid ? extra : 0);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!extraValid) return;
    setSaving(true);
    setError(null);
    invoicesApi
      .create({
        bookingId: booking.bookingId,
        ...(extra > 0 ? { additionalCharges: extra, additionalChargesNote: note.trim() || undefined } : {}),
      })
      .then(onCreated)
      .catch((err) => setError(getApiErrorMessage(err, 'Could not issue the invoice')))
      .finally(() => setSaving(false));
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Issue invoice"
      description={`${booking.patient.fullName} · ${booking.doctor.fullName} · ${booking.startTime}`}
    >
      <form onSubmit={submit} className="space-y-4">
        <div className="flex items-center justify-between rounded-[7px] bg-bg px-4 py-3 text-[13px]">
          <span className="text-ink-secondary">Consultation fee</span>
          <span className="tabular-nums text-ink">{formatAmount(booking.consultationFee, currency)}</span>
        </div>

        <Input
          label="Additional charges (optional)"
          type="text"
          inputMode="decimal"
          placeholder="0.00"
          value={additional}
          onChange={(e) => setAdditional(e.target.value)}
          error={additional !== '' && !extraValid ? 'Enter an amount with up to two decimals' : undefined}
        />
        {extra > 0 && (
          <Input
            label="Reason for the charge"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={255}
            placeholder="For example: dressing change"
          />
        )}

        <div className="flex items-center justify-between rounded-[7px] border border-border px-4 py-3">
          <span className="text-[13px] font-medium text-ink">Total</span>
          <span className="text-[16px] font-semibold tabular-nums text-ink">
            {formatAmount(total, currency)}
          </span>
        </div>

        {error && (
          <p role="alert" className="text-[13px] text-danger">
            {error}
          </p>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={saving} disabled={!extraValid}>
            Issue invoice
          </Button>
        </div>
      </form>
    </Modal>
  );
}
