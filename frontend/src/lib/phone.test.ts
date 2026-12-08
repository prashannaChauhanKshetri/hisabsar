import { formatPhone, phoneDigits } from './phone';

describe('phone numbers', () => {
  it('keeps the digits and drops +977, as the server does', () => {
    expect(phoneDigits('+977 985-8021234')).toBe('9858021234');
    expect(phoneDigits('00977 9858021234')).toBe('9858021234');
    expect(phoneDigits('(081) 520.123')).toBe('081520123');
  });

  it('refuses what is not a phone number', () => {
    expect(phoneDigits('12345')).toBeNull();
    expect(phoneDigits('98580212345')).toBeNull();
    expect(phoneDigits('98580abc12')).toBeNull();
  });

  it('shows a mobile number as people say it', () => {
    expect(formatPhone('9858021234')).toBe('985-8021234');
    expect(formatPhone('081520123')).toBe('081520123');
  });
});
