import { clinicClock } from '../../modules/slots/clock';
import { isValidTimezone } from './is-iana-timezone';

describe('isValidTimezone', () => {
  it.each(['Asia/Kathmandu', 'Europe/London', 'America/New_York', 'UTC', ' Asia/Kathmandu '])(
    'accepts %p',
    (zone) => {
      expect(isValidTimezone(zone)).toBe(true);
    },
  );

  it.each(['Mars/Olympus', 'Kathmandu', 'not a zone', '', '   ', 'Asia/Kathmandu/Extra'])(
    'rejects %p',
    (zone) => {
      expect(isValidTimezone(zone)).toBe(false);
    },
  );

  it.each([null, undefined, 42, {}, ['Asia/Kathmandu']])('rejects non-string %p', (value) => {
    expect(isValidTimezone(value)).toBe(false);
  });

  it('accepts exactly the zones the clinic clock can evaluate', () => {
    // Guards against the validator and clock.ts drifting apart.
    for (const zone of ['Asia/Kathmandu', 'Europe/London', 'Mars/Olympus']) {
      let clockWorks = true;
      try {
        clinicClock(zone, new Date());
      } catch {
        clockWorks = false;
      }
      expect(isValidTimezone(zone)).toBe(clockWorks);
    }
  });
});
