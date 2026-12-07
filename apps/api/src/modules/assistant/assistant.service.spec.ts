import { ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PublicBookingService } from '../public-booking/public-booking.service';
import { AssistantService } from './assistant.service';

describe('AssistantService', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  function makeService(apiKey: string | undefined) {
    const config = {
      get: jest.fn((key: string) => (key === 'GROQ_API_KEY' ? apiKey : undefined)),
    } as unknown as ConfigService;

    const publicBooking = {
      getClinicInfo: jest.fn().mockResolvedValue({
        name: 'City Clinic',
        slug: 'city-clinic',
        timezone: 'UTC',
        currency: 'GBP',
      }),
      listDoctors: jest.fn().mockResolvedValue([
        { id: 'doc-1', fullName: 'Dr. Asha', specialty: 'Cardiology', consultationFee: 50 },
      ]),
      getSlots: jest.fn().mockResolvedValue({
        date: '2026-12-05',
        timezone: 'UTC',
        slotDurationMinutes: 30,
        slots: [{ startTime: '09:00', endTime: '09:30' }],
      }),
      createBooking: jest.fn().mockResolvedValue({
        reference: 'MS-2026-AI001',
        status: 'confirmed',
        date: '2026-12-05',
        startTime: '09:00',
        endTime: '09:30',
        timezone: 'UTC',
        clinic: { name: 'City Clinic', slug: 'city-clinic' },
        doctor: { id: 'doc-1', fullName: 'Dr. Asha', specialty: 'Cardiology' },
        patient: { fullName: 'Ramesh', phone: '+447700900001' },
      }),
    } as unknown as PublicBookingService;

    return { service: new AssistantService(config, publicBooking), publicBooking };
  }

  it('throws 503 when GROQ_API_KEY is not configured', async () => {
    const { service } = makeService(undefined);
    await expect(
      service.chat('city-clinic', { messages: [{ role: 'user', content: 'Hi' }] }, null),
    ).rejects.toThrow(ServiceUnavailableException);
  });

  it('executes list_doctors tool call and returns the final assistant reply', async () => {
    const { service, publicBooking } = makeService('gsk_test_key');

    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          choices: [
            {
              message: {
                role: 'assistant',
                content: null,
                tool_calls: [
                  {
                    id: 'call_1',
                    type: 'function',
                    function: { name: 'list_doctors', arguments: '{}' },
                  },
                ],
              },
            },
          ],
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          choices: [
            {
              message: {
                role: 'assistant',
                content: 'Dr. Asha (Cardiology) is available at City Clinic.',
              },
            },
          ],
        }),
      });
    global.fetch = fetchMock as unknown as typeof fetch;

    const result = await service.chat(
      'city-clinic',
      { messages: [{ role: 'user', content: 'Which doctors do you have?' }] },
      '127.0.0.1',
    );

    expect(publicBooking.listDoctors).toHaveBeenCalledWith('city-clinic', { q: undefined });
    expect(result.reply).toContain('Dr. Asha');
    expect(result.booking).toBeNull();
  });
});
