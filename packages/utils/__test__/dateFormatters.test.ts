import { describe, expect, it } from 'vitest';
import {
  formatShort,
  formatFullDate,
  formatShortDateTime,
  formatDayMonthYearShort,
  formatMonthYearShort,
} from '../src/dateFormatters';
import { getNumericDatePattern } from '../src/dateTime';

const PRIMARY_TZ = 'Pacific/Auckland';

describe('dateFormatters locale handling', () => {
  const storedDateTime = '2024-04-12 15:30:00';

  it('formats day/month order according to the given locale', () => {
    expect(formatShort(storedDateTime, PRIMARY_TZ, null, 'en-GB')).toBe('12/04/2024');
    expect(formatShort(storedDateTime, PRIMARY_TZ, null, 'en-US')).toBe('04/12/2024');
  });

  it('formats full dates according to the given locale', () => {
    expect(formatFullDate(storedDateTime, PRIMARY_TZ, null, 'en-GB')).toBe('12 April 2024');
    expect(formatFullDate(storedDateTime, PRIMARY_TZ, null, 'en-US')).toBe('April 12, 2024');
  });

  it('threads the locale through compound formatters', () => {
    expect(formatShortDateTime(storedDateTime, PRIMARY_TZ, null, 'en-GB')).toBe(
      '12/04/2024 03:30pm',
    );
    expect(formatShortDateTime(storedDateTime, PRIMARY_TZ, null, 'en-US')).toBe(
      '04/12/2024 3:30pm',
    );
  });

  it('orders day/month/year per locale, with a short month and no comma', () => {
    expect(formatDayMonthYearShort(storedDateTime, PRIMARY_TZ, null, 'en-GB')).toBe("12 Apr '24");
    expect(formatDayMonthYearShort(storedDateTime, PRIMARY_TZ, null, 'en-US')).toBe("Apr 12 '24");
    expect(formatDayMonthYearShort(storedDateTime, PRIMARY_TZ, null, 'en-AU')).toBe("12 Apr '24");
  });

  it('formats a short month/year with a short month and no comma', () => {
    expect(formatMonthYearShort(storedDateTime, PRIMARY_TZ, null, 'en-GB')).toBe("Apr '24");
    expect(formatMonthYearShort(storedDateTime, PRIMARY_TZ, null, 'en-US')).toBe("Apr '24");
    expect(formatMonthYearShort(storedDateTime, PRIMARY_TZ, null, 'en-AU')).toBe("Apr '24");
  });

  it('gives the date-fns pattern matching the short date of each locale', () => {
    expect(getNumericDatePattern('en-GB')).toBe('dd/MM/yyyy');
    expect(getNumericDatePattern('en-US')).toBe('MM/dd/yyyy');
    expect(getNumericDatePattern('de-DE')).toBe('dd.MM.yyyy');
    expect(getNumericDatePattern('sv-SE')).toBe('yyyy-MM-dd');
    expect(getNumericDatePattern('th-TH')).toBe('dd/MM/yyyy');
    expect(getNumericDatePattern('ar-EG')).toBe('dd/MM/yyyy');
    expect(getNumericDatePattern('not a locale')).toBe('dd/MM/yyyy');
  });

  it('falls back to the runtime locale when none is given', () => {
    const runtimeDefault = Intl.DateTimeFormat().resolvedOptions().locale;
    expect(formatShort(storedDateTime, PRIMARY_TZ)).toBe(
      formatShort(storedDateTime, PRIMARY_TZ, null, runtimeDefault),
    );
  });
});
