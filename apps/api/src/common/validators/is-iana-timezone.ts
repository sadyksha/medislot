import { registerDecorator, ValidationOptions } from 'class-validator';

/**
 * True when the runtime accepts the value as a time zone. This is the same check the clinic
 * clock uses (see modules/slots/clock.ts), so anything that passes here cannot crash slot or
 * booking calculations later.
 */
export function isValidTimezone(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const zone = value.trim();
  if (zone === '') return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

/** Validates an IANA time zone name such as "Asia/Kathmandu" or "UTC". */
export function IsTimezone(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isTimezone',
      target: object.constructor,
      propertyName,
      options: {
        message: `${propertyName} must be a valid IANA time zone (for example Asia/Kathmandu)`,
        ...validationOptions,
      },
      validator: {
        validate: (value: unknown) => isValidTimezone(value),
      },
    });
  };
}
