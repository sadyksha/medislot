import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Bot, Download, Send, Sparkles, X } from 'lucide-react';
import type { PublicBookingConfirmation, PublicClinicInfo } from '@medislot/shared';
import { getApiErrorMessage } from '../../api';
import { publicApi } from '../../api/public';
import { downloadBookingSlipPdf } from '../../lib/pdf';

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  booking?: PublicBookingConfirmation | null;
}

const QUICK_PROMPTS = [
  'Which doctors are available?',
  'What slots are open tomorrow?',
  'Help me book an appointment',
];

export function AssistantWidget({ slug, info }: { slug: string; info: PublicClinicInfo }) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: 'assistant',
      content: `Hi! I'm the ${info.name} AI Booking Assistant. I can help you check doctors, find open time slots, and book an appointment.`,
    },
  ]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open && listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [open, messages, sending]);

  const sendMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || sending) return;

    const nextMessages: ChatMessage[] = [...messages, { role: 'user', content: trimmed }];
    setMessages(nextMessages);
    setInput('');
    setError(null);
    setSending(true);

    try {
      // Send conversation history (excluding the initial greeting if needed, or up to last 16 turns).
      const payload = nextMessages.slice(-16).map((m) => ({ role: m.role, content: m.content }));
      const res = await publicApi.chatAssistant(slug, payload);
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: res.reply, booking: res.booking ?? null },
      ]);
    } catch (err) {
      setError(
        getApiErrorMessage(err, 'The AI assistant could not respond right now. Please use the booking form.'),
      );
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  return (
    <div className="fixed bottom-5 right-5 z-40">
      {open ? (
        <section
          aria-label="AI Booking Assistant"
          className="flex h-[520px] w-[360px] max-w-[calc(100vw-2.5rem)] flex-col overflow-hidden rounded-[14px] border border-border bg-surface shadow-xl"
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-border bg-primary px-4 py-3 text-white">
            <div className="flex items-center gap-2">
              <Bot size={18} aria-hidden="true" />
              <div>
                <h2 className="text-[14px] font-semibold leading-tight">AI Booking Assistant</h2>
                <p className="text-[11px] text-white/80">Scheduling help · Not medical advice</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close AI assistant"
              className="rounded-[6px] p-1 text-white/80 hover:bg-white/15 hover:text-white"
            >
              <X size={16} />
            </button>
          </div>

          {/* Disclosure banner */}
          <div className="border-b border-border bg-surface-subtle px-3.5 py-2 text-[11px] text-ink-secondary">
            Automated assistant powered by AI. Share only the contact details needed to book — do not
            enter sensitive medical records.
          </div>

          {/* Messages */}
          <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto px-3.5 py-3">
            {messages.map((m, idx) => (
              <div
                key={idx}
                className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[85%] whitespace-pre-wrap rounded-[10px] px-3 py-2 text-[13px] leading-relaxed ${
                    m.role === 'user'
                      ? 'bg-primary text-white'
                      : 'border border-border bg-surface-subtle text-ink'
                  }`}
                >
                  {m.content}
                </div>

                {m.booking && (
                  <div className="mt-2 w-[85%] rounded-[10px] border border-success/30 bg-success-bg/50 p-3 text-[12px] text-ink">
                    <p className="font-semibold text-success">Booking confirmed</p>
                    <p className="mt-1 font-mono text-[13px] font-semibold tracking-wider text-primary">
                      {m.booking.reference}
                    </p>
                    <p className="mt-1 text-ink-secondary">
                      {m.booking.doctor.fullName} · {m.booking.date} at {m.booking.startTime}
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        downloadBookingSlipPdf({
                          reference: m.booking!.reference,
                          clinicName: info.name,
                          clinicAddress: info.address,
                          clinicPhone: info.phone,
                          doctorName: m.booking!.doctor.fullName,
                          doctorSpecialty: m.booking!.doctor.specialty,
                          date: m.booking!.date,
                          startTime: m.booking!.startTime,
                          endTime: m.booking!.endTime,
                          timezone: m.booking!.timezone,
                          status: m.booking!.status,
                          patientName: m.booking!.patient?.fullName ?? null,
                          patientPhone: m.booking!.patient?.phone ?? null,
                          visitNotes: m.booking!.visitNotes,
                        })
                      }
                      className="mt-2 inline-flex items-center gap-1 font-medium text-primary hover:underline"
                    >
                      <Download size={13} />
                      Download PDF slip
                    </button>
                  </div>
                )}
              </div>
            ))}

            {sending && (
              <div className="text-[12px] text-ink-muted">Assistant is checking availability...</div>
            )}

            {error && (
              <div className="rounded-[8px] border border-danger/30 bg-danger-bg px-3 py-2 text-[12px] text-danger">
                {error}
              </div>
            )}

            {messages.length === 1 && !sending && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {QUICK_PROMPTS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => void sendMessage(q)}
                    className="rounded-full border border-border bg-surface px-2.5 py-1 text-[12px] text-ink-secondary hover:border-primary/50 hover:text-primary"
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Input */}
          <form onSubmit={handleSubmit} className="flex items-center gap-2 border-t border-border p-2.5">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about doctors or slots..."
              maxLength={1000}
              disabled={sending}
              className="h-9 flex-1 rounded-[8px] border border-border bg-bg px-3 text-[13px] text-ink placeholder:text-ink-muted focus:border-primary focus:outline-none"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              aria-label="Send message"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] bg-primary text-white transition hover:bg-primary/90 disabled:opacity-50"
            >
              <Send size={15} />
            </button>
          </form>
        </section>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-2 rounded-full bg-primary px-4 py-3 text-[14px] font-medium text-white shadow-lg transition hover:bg-primary/90"
        >
          <Sparkles size={16} aria-hidden="true" />
          AI Assistant
        </button>
      )}
    </div>
  );
}
