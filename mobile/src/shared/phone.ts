export const MAX_PHONE_DIGITS = 11;

export function normalizePhoneNumber(value: string): string {
  return value.replace(/\D/g, "").slice(0, MAX_PHONE_DIGITS);
}

export function isValidPhoneNumber(value: string): boolean {
  return /^\d{11}$/.test(value);
}
