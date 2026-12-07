import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'crypto';
import { PublicBookingService } from '../public-booking/public-booking.service';
import { clinicClock } from '../slots/clock';
import { AssistantChatDto } from './dto/assistant.dto';

interface GroqToolCall {
  id: string;
  type: 'function';
  function: {
    name: string;
    arguments: string;
  };
}

interface GroqMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  tool_calls?: GroqToolCall[];
  tool_call_id?: string;
}

interface GroqResponse {
  choices?: Array<{
    message?: {
      role?: string;
      content?: string | null;
      tool_calls?: GroqToolCall[];
    };
  }>;
  error?: { message?: string };
}

const TOOLS = [
  {
    type: 'function',
    function: {
      name: 'list_doctors',
      description: 'List active doctors at this clinic. Optional search query by name or specialty.',
      parameters: {
        type: 'object',
        properties: {
          q: { type: 'string', description: 'Optional name or specialty filter' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_available_slots',
      description: 'Get open appointment time slots for a specific doctor on a given date (YYYY-MM-DD).',
      parameters: {
        type: 'object',
        properties: {
          doctorId: { type: 'string', description: 'Doctor UUID from list_doctors' },
          date: { type: 'string', description: 'Clinic-local date in YYYY-MM-DD format' },
        },
        required: ['doctorId', 'date'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_booking',
      description:
        'Book an appointment slot for the patient. Only call this after the patient has confirmed the doctor, date, time, and provided their full name, phone number, and email address.',
      parameters: {
        type: 'object',
        properties: {
          doctorId: { type: 'string', description: 'Doctor UUID' },
          date: { type: 'string', description: 'Date in YYYY-MM-DD format' },
          startTime: { type: 'string', description: 'Slot start time in HH:mm format' },
          fullName: { type: 'string', description: 'Patient full name' },
          phone: { type: 'string', description: 'Patient phone number' },
          email: { type: 'string', description: 'Patient email address' },
          visitNotes: { type: 'string', description: 'Optional brief reason for visit' },
        },
        required: ['doctorId', 'date', 'startTime', 'fullName', 'phone', 'email'],
      },
    },
  },
];

@Injectable()
export class AssistantService {
  private readonly logger = new Logger(AssistantService.name);
  private readonly apiKey: string | null;
  private readonly model: string;

  constructor(
    private readonly config: ConfigService,
    private readonly publicBookingService: PublicBookingService,
  ) {
    this.apiKey = config.get<string>('GROQ_API_KEY')?.trim() || null;
    this.model = config.get<string>('GROQ_MODEL')?.trim() || 'openai/gpt-oss-20b';
  }

  async chat(slug: string, dto: AssistantChatDto, ipAddress: string | null) {
    if (!this.apiKey) {
      throw new ServiceUnavailableException(
        'The AI booking assistant is not configured on this server.',
      );
    }

    // Verify clinic exists and is accepting bookings before calling the LLM.
    const clinic = await this.publicBookingService.getClinicInfo(slug);
    const today = clinicClock(clinic.timezone, new Date()).date;

    const systemPrompt = [
      `You are the MediSlot AI Booking Assistant for "${clinic.name}".`,
      `Today's date in the clinic timezone (${clinic.timezone}) is ${today}.`,
      `Currency: ${clinic.currency}.`,
      '',
      'Your role:',
      '- Help patients browse doctors, check live available time slots, and book appointments.',
      '- Use the provided tools for real clinic data. Never invent doctor names, fees, or time slots.',
      '- Before calling create_booking, confirm the doctor, date, start time, and collect the patient\'s full name, phone number, and email.',
      '- Keep replies concise, friendly, and clear.',
      '',
      'Privacy & safety rules:',
      '- You are NOT a doctor. Never give medical diagnoses, prescriptions, or clinical advice.',
      '- If a patient describes an emergency or urgent medical symptoms, advise them to contact emergency services or a qualified clinician immediately.',
      '- Ask only for the minimum contact details needed to book an appointment; discourage sharing sensitive medical history.',
    ].join('\n');

    const conversation: GroqMessage[] = [
      { role: 'system', content: systemPrompt },
      ...dto.messages.map((m) => ({ role: m.role, content: m.content })),
    ];

    let createdBooking: Record<string, unknown> | null = null;

    // Allow up to 4 tool-call rounds before returning the final assistant reply.
    for (let round = 0; round < 4; round++) {
      const data = await this.callGroq(conversation);
      const message = data.choices?.[0]?.message;
      if (!message) {
        throw new ServiceUnavailableException('AI assistant returned an empty response.');
      }

      const toolCalls = message.tool_calls;
      if (!toolCalls || toolCalls.length === 0) {
        return {
          reply: message.content?.trim() || 'How can I help you with your appointment today?',
          booking: createdBooking,
        };
      }

      conversation.push({
        role: 'assistant',
        content: message.content ?? null,
        tool_calls: toolCalls,
      });

      for (const call of toolCalls) {
        const result = await this.executeTool(slug, call, ipAddress);
        if (call.function.name === 'create_booking' && result && !('error' in result)) {
          createdBooking = result;
        }
        conversation.push({
          role: 'tool',
          tool_call_id: call.id,
          content: JSON.stringify(result),
        });
      }
    }

    return {
      reply: 'I checked the clinic schedule for you. Please let me know which doctor, date, and time you would like to book.',
      booking: createdBooking,
    };
  }

  private async executeTool(
    slug: string,
    call: GroqToolCall,
    ipAddress: string | null,
  ): Promise<Record<string, unknown>> {
    let args: Record<string, unknown> = {};
    try {
      args = call.function.arguments ? (JSON.parse(call.function.arguments) as Record<string, unknown>) : {};
    } catch {
      return { error: 'Invalid tool arguments' };
    }

    try {
      if (call.function.name === 'list_doctors') {
        const q = typeof args.q === 'string' ? args.q : undefined;
        const doctors = await this.publicBookingService.listDoctors(slug, { q });
        return { doctors };
      }

      if (call.function.name === 'get_available_slots') {
        const doctorId = String(args.doctorId ?? '');
        const date = String(args.date ?? '');
        const res = await this.publicBookingService.getSlots(slug, { doctorId, date });
        return res as unknown as Record<string, unknown>;
      }

      if (call.function.name === 'create_booking') {
        const booking = await this.publicBookingService.createBooking(
          slug,
          {
            doctorId: String(args.doctorId ?? ''),
            date: String(args.date ?? ''),
            startTime: String(args.startTime ?? ''),
            patient: {
              fullName: String(args.fullName ?? ''),
              phone: String(args.phone ?? ''),
              email: String(args.email ?? ''),
            },
            visitNotes: typeof args.visitNotes === 'string' ? args.visitNotes : undefined,
            idempotencyKey: `ai-${randomUUID()}`,
          },
          ipAddress,
        );
        return booking as unknown as Record<string, unknown>;
      }

      return { error: `Unknown tool: ${call.function.name}` };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Tool execution failed';
      return { error: msg };
    }
  }

  private async callGroq(messages: GroqMessage[]): Promise<GroqResponse> {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        messages,
        tools: TOOLS,
        tool_choice: 'auto',
        temperature: 0.3,
        max_tokens: 600,
      }),
    });

    const data = (await res.json()) as GroqResponse;
    if (!res.ok) {
      this.logger.warn(`Groq API error (${res.status}): ${data.error?.message ?? 'unknown'}`);
      throw new ServiceUnavailableException(
        'The AI assistant is temporarily unavailable. You can still book directly using the form.',
      );
    }

    return data;
  }
}
