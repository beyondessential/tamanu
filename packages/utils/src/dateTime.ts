import {
  differenceInMilliseconds as dateFnsDifferenceInMilliseconds,
  format as dateFnsFormat,
  differenceInMonths,
  differenceInWeeks,
  differenceInYears,
  endOfDay,
  formatISO9075,
  isBefore,
  isMatch,
  isSameDay,
  isValid,
  isWithinInterval,
  max,
  min,
  parse,
  parseISO,
  startOfDay,
  startOfWeek,
  sub,
  eachDayOfInterval,
  startOfMonth,
  endOfMonth,
  type DurationUnit,
  type Interval,
} from 'date-fns';
import { Temporal } from 'temporal-polyfill';
import { z } from 'zod';

import { TIME_UNIT_OPTIONS } from '@tamanu/constants';

export type DateInput = string | Date | null | undefined;

export const ISO9075_DATE_FORMAT = 'yyyy-MM-dd';
export const ISO9075_DATETIME_FORMAT = 'yyyy-MM-dd HH:mm:ss';

export const isISOString = (dateString: string) =>
  isMatch(dateString, ISO9075_DATETIME_FORMAT) || isMatch(dateString, ISO9075_DATE_FORMAT);

export const isISO9075DateString = (dateString: string) => isMatch(dateString, ISO9075_DATE_FORMAT);

/** Extracts the date portion (YYYY-MM-DD) from a datetime string, returning null/undefined as-is. */
export const trimToDate = (date: string | null | undefined): string | null | undefined =>
  date?.slice(0, 10);

/** Extracts the time portion (HH:mm:ss) from a datetime string */
export const trimToTime = (date: string | null | undefined): string | null | undefined => {
  const time = date?.slice(11, 19);
  return time?.length === 5 ? `${time}:00` : time;
};

const makeDateObject = (date: string | Date) => {
  if (typeof date !== 'string') return date;
  return isISOString(date) ? parseISO(date) : new Date(date.replace(' ', 'T'));
};

/**
 * @param date - usually an ISO 9075 date_time_string or date_string but could
 * also be an ISO 8601 date string or Date object. Handles all gracefully.
 * If you know you have an ISO 9075 string, just use parseISO from date-fns.
 */
export const parseDate = (date: DateInput) => {
  if (date == null) return null;
  if (typeof date === 'string' && date.trim() === '') return null;

  const dateObj = makeDateObject(date);
  if (!isValid(dateObj)) throw new Error('Not a valid date');
  return dateObj;
};

export const toDateTimeString = (date: DateInput) => {
  const parsed = parseDate(date);
  return parsed ? formatISO9075(parsed, { representation: 'complete' }) : null;
};

export const toDateString = (date: DateInput) => {
  const parsed = parseDate(date);
  return parsed ? formatISO9075(parsed, { representation: 'date' }) : null;
};

/** "MO" - Uppercase 2 letter weekday representation for scheduling */
export const toWeekdayCode = (date: DateInput) => {
  const parsed = parseDate(date);
  return parsed ? dateFnsFormat(parsed, 'iiiiii').toUpperCase() : null;
};

/**
 * Get ISO 9075 date string for current date.
 * Note: Not timezone-aware — use getCurrentDate from DateTimeContext on the client.
 */
export const getCurrentDateString = () => formatISO9075(new Date(), { representation: 'date' });

/**
 * Get ISO 9075 datetime string for current datetime.
 * Note: Not timezone-aware — use getCurrentDateTime from DateTimeContext on the client.
 */
export const getCurrentDateTimeString = () => formatISO9075(new Date());

export const getDateTimeSubtractedFromNow = (daysToSubtract: number) =>
  toDateTimeString(sub(new Date(), { days: daysToSubtract }));

/** Don't use this when targeting a datestring or datetimestring column */
export const getCurrentISO8601DateString = () => new Date().toISOString();

export const convertISO9075toRFC3339 = (dateString: string | null | undefined) => {
  const parsedDate = dateString == null ? new Date() : parseISO(dateString);
  return dateFnsFormat(parsedDate, "yyyy-MM-dd'T'HH:mm:ss.SSS'Z'");
};

const ageIn = (diffFn: (a: Date, b: Date) => number) => (dob: string) =>
  diffFn(new Date(), parseISO(dob));

export const ageInWeeks = ageIn(differenceInWeeks);
export const ageInMonths = ageIn(differenceInMonths);
export const ageInYears = ageIn(differenceInYears);

export type AgeRange = {
  ageMin: number;
  ageMax: number;
  ageUnit: DurationUnit;
};

const getAgeRangeInMinutes = ({ ageMin = -Infinity, ageMax = Infinity, ageUnit }: AgeRange) => {
  const timeUnit = TIME_UNIT_OPTIONS.find(option => option.unit === ageUnit);
  if (!timeUnit) return null;

  const conversionValue = timeUnit.minutes;
  return {
    ageMin: ageMin * conversionValue,
    ageMax: ageMax * conversionValue,
    previousAgeUnit: ageUnit,
  };
};

type MinutesRange = Omit<AgeRange, 'ageUnit'>;
type CrossUnitComparator = (a: MinutesRange, b: MinutesRange) => boolean;

export const doAgeRangesHaveGaps = (rangesArray: AgeRange[]) => {
  const conversions: Partial<
    Record<DurationUnit, Partial<Record<DurationUnit, CrossUnitComparator>>>
  > = {
    weeks: {
      months: (a, b) => {
        const weeks = a.ageMax / 60 / 24 / 7;
        const months = b.ageMin / 60 / 24 / 30;
        return weeks / 4 !== months;
      },
      years: (a, b) => {
        const weeks = a.ageMax / 60 / 24 / 7;
        const years = b.ageMin / 60 / 24 / 365;
        return weeks / 52 !== years;
      },
    },
    months: {
      years: (a, b) => {
        const months = a.ageMax / 60 / 24 / 30;
        const years = b.ageMin / 60 / 24 / 365;
        return months / 12 !== years;
      },
    },
  };

  // Get all values into same time unit and sort by ageMin low to high
  const normalized = rangesArray.map(getAgeRangeInMinutes).filter(range => range !== null);
  normalized.sort((a, b) => a.ageMin - b.ageMin);

  return normalized.some((rangeA, i) => {
    const rangeB = normalized[i + 1];
    if (!rangeB) return false;

    if (rangeA.previousAgeUnit !== rangeB.previousAgeUnit) {
      // Cross-unit boundary — minute comparison may not be reliable, use explicit conversion
      const conversion = conversions[rangeA.previousAgeUnit]?.[rangeB.previousAgeUnit];
      if (conversion) return conversion(rangeA, rangeB);
    }
    return rangeA.ageMax !== rangeB.ageMin;
  });
};

export const doAgeRangesOverlap = (rangesArray: AgeRange[]) =>
  rangesArray.some((rangeA, aIndex) =>
    rangesArray.some((rangeB, bIndex) => {
      if (aIndex >= bIndex) return false;

      const a = getAgeRangeInMinutes(rangeA);
      const b = getAgeRangeInMinutes(rangeB);
      if (!a || !b) return false;

      // Min inclusive, max exclusive — standard half-open interval overlap check
      return a.ageMin < b.ageMax && b.ageMin < a.ageMax;
    }),
  );

export const format = (date: DateInput, formatStr: string) => {
  const parsed = parseDate(date);
  return parsed ? dateFnsFormat(parsed, formatStr) : null;
};

export const differenceInMilliseconds = (a: number | string | Date, b: number | string | Date) =>
  dateFnsDifferenceInMilliseconds(new Date(a), new Date(b));

/** The locale the runtime actually formats with when none is specified. */
export const locale = Intl.DateTimeFormat().resolvedOptions().locale;

const DATE_FNS_TOKENS: Partial<Record<Intl.DateTimeFormatPartTypes, string>> = {
  day: 'dd',
  month: 'MM',
  year: 'yyyy',
};

/** date-fns pattern for a numeric date in the locale's field order: "dd/MM/yyyy", "MM/dd/yyyy" */
export const getNumericDatePattern = (dateLocale?: string): string => {
  try {
    return new Intl.DateTimeFormat(dateLocale, {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      calendar: 'gregory',
      numberingSystem: 'latn',
    })
      .formatToParts(new Date(2000, 0, 1))
      .map(
        ({ type, value }) =>
          DATE_FNS_TOKENS[type] ??
          (/\p{L}/u.test(value) ? `'${value.replace(/'/g, "''")}'` : value),
      )
      .join('')
      .replace(/\p{Cf}/gu, '');
  } catch {
    return 'dd/MM/yyyy';
  }
};

/** Parses text in `primaryFormat`, else as a date, date-time or time in `datePattern`'s field order, else as ISO */
export const parseTypedDate = (
  value: string,
  primaryFormat: string | undefined,
  datePattern: string,
  referenceDate: Date,
): Date | null => {
  const formats = [
    primaryFormat,
    `${datePattern} hh:mm a`,
    `${datePattern} HH:mm`,
    datePattern,
    'HH:mm',
    'HH:mm:ss',
  ];
  for (const format of formats) {
    if (!format) continue;
    const date = parse(value, format, referenceDate);
    if (isValid(date)) return date;
  }
  const iso = parseISO(value);
  return isValid(iso) ? iso : null;
};

export const isStartOfThisWeek = (date: Date | number) =>
  isSameDay(date, startOfWeek(new Date(), { weekStartsOn: 1 }));

export const endpointsOfDay = (date: Date | number) => [startOfDay(date), endOfDay(date)];

/** Returns `true` iff `interval1` is a subset of `interval2` (not necessarily strict). */
export const isIntervalWithinInterval = (interval1: Interval, interval2: Interval) => {
  const { start, end } = interval1;
  return isWithinInterval(start, interval2) && isWithinInterval(end, interval2);
};

/** Returns `true` iff `date` is in [`interval.start`, `interval.end`). */
export const isWithinIntervalExcludingEnd = (date: Date | number, interval: Interval) =>
  isBefore(date, interval.end) && isWithinInterval(date, interval);

const boundValidDate = (fn: typeof max) => (dates: (Date | number)[]) => {
  const validDates = dates.filter(isValid);
  return validDates.length === 0 ? null : fn(validDates);
};

export const maxValidDate = boundValidDate(max);
export const minValidDate = boundValidDate(min);

export const eachDayInMonth = (date: Date) =>
  eachDayOfInterval({
    start: startOfMonth(date),
    end: endOfMonth(date),
  });

const iso9075Validator = (regex: RegExp, message: string) =>
  z.string().refine((val: string) => regex.test(val) && isValid(parseISO(val.replace(' ', 'T'))), {
    message,
  });

export const dateCustomValidation = iso9075Validator(
  /^\d{4}-\d{2}-\d{2}$/,
  'Invalid date format, expected YYYY-MM-DD',
).describe('__dateCustomValidation__');

/** Canonical 24-hour time stored in `survey_response_answers.body` for `Time` questions. */
export const PLAIN_TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/;

export const timeCustomValidation = z
  .string()
  .refine((val: string) => PLAIN_TIME_PATTERN.test(val), {
    message: 'Invalid time format, expected HH:MM:SS',
  });

export const datetimeCustomValidation = iso9075Validator(
  /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/,
  'Invalid datetime format, expected YYYY-MM-DD HH:MM:SS',
).describe('__datetimeCustomValidation__');

const pad = (n: number) => String(n).padStart(2, '0');

const formatTemporal = (
  dt: Temporal.PlainDateTime | Temporal.ZonedDateTime,
  separator: string,
  alwaysIncludeSeconds: boolean,
) => {
  const { year, month, day, hour, minute, second } = dt;
  const yyyy = String(year).padStart(4, '0');
  const base = `${yyyy}-${pad(month)}-${pad(day)}${separator}${pad(hour)}:${pad(minute)}`;
  return alwaysIncludeSeconds || second !== 0 ? `${base}:${pad(second)}` : base;
};

const toISO9075DateTime = (dt: Temporal.PlainDateTime | Temporal.ZonedDateTime) =>
  formatTemporal(dt, ' ', true);

const toDateTimeLocalFormat = (dt: Temporal.PlainDateTime | Temporal.ZonedDateTime) =>
  formatTemporal(dt, 'T', false);

const parseDateTimeString = (date: string, primaryTimeZone: string): Temporal.PlainDateTime => {
  const normalized = date.replace(' ', 'T');
  if (/[Zz]$/.test(normalized)) {
    const instant = Temporal.Instant.from(normalized);
    const tz = primaryTimeZone ?? Temporal.Now.timeZoneId();
    return instant.toZonedDateTimeISO(tz).toPlainDateTime();
  }
  return Temporal.PlainDateTime.from(normalized);
};

const getDisplayTimezone = (primaryTimeZone: string, facilityTimeZone?: string | null) =>
  facilityTimeZone ?? primaryTimeZone;

const isTimezoneError = (error: unknown): boolean =>
  error instanceof RangeError && /time\s*zone/i.test(String(error));

const logDateError = (
  fnName: string,
  error: unknown,
  value: unknown,
  primaryTimeZone: string,
  facilityTimeZone?: string | null,
) => {
  if (isTimezoneError(error)) {
    console.error(
      `[${fnName}] Invalid timezone configuration — primaryTimeZone: ${JSON.stringify(primaryTimeZone)}, facilityTimeZone: ${JSON.stringify(facilityTimeZone)}. Error:`,
      error,
    );
  } else {
    console.warn(`[${fnName}] Failed to process date value ${JSON.stringify(value)}:`, error);
  }
};

export const intlFormatDate = (
  date: DateInput,
  formatOptions: Intl.DateTimeFormatOptions,
  fallback = 'Unknown',
  primaryTimeZone: string,
  facilityTimeZone?: string | null,
  localeOverride?: string,
) => {
  if (!date) return fallback;
  const displayLocale = localeOverride ?? locale;

  try {
    if (date instanceof Date) {
      if (!isValid(date)) return fallback;
      return date.toLocaleString(displayLocale, formatOptions);
    }

    if (isISO9075DateString(date)) {
      const plainDate = Temporal.PlainDate.from(date);
      const timeKeys = ['hour', 'minute', 'second', 'timeStyle', 'dayPeriod'] as const;
      const hasTimeOptions = timeKeys.some(key => key in formatOptions);
      if (hasTimeOptions) {
        return plainDate.toPlainDateTime().toLocaleString(displayLocale, formatOptions);
      }
      return plainDate.toLocaleString(displayLocale, formatOptions);
    }

    const displayTz = getDisplayTimezone(primaryTimeZone, facilityTimeZone);
    const plain = parseDateTimeString(date, primaryTimeZone);

    if (primaryTimeZone && displayTz) {
      return plain
        .toZonedDateTime(primaryTimeZone)
        .withTimeZone(displayTz)
        .toLocaleString(displayLocale, formatOptions);
    }

    return plain.toLocaleString(displayLocale, formatOptions);
  } catch (error) {
    logDateError('intlFormatDate', error, date, primaryTimeZone, facilityTimeZone);
    return fallback;
  }
};

/** Get current datetime string in a specific timezone (ISO 9075 — space-separated, for storage) */
export const getCurrentDateTimeStringInTimezone = (timezone: string) =>
  toISO9075DateTime(Temporal.Now.zonedDateTimeISO(timezone ?? Temporal.Now.timeZoneId()));

/**
 * Format an absolute instant (a timestamptz column, read back as a JS Date) as an ISO 9075
 * datetime string in `timezone`. Unlike toDateTimeString — which renders in the Node process's
 * local timezone — this lets an instant be compared against stored primary-timezone strings.
 */
export const instantToDateTimeStringInTimezone = (date: Date, timezone: string) =>
  toISO9075DateTime(
    Temporal.Instant.fromEpochMilliseconds(date.getTime()).toZonedDateTimeISO(
      timezone ?? Temporal.Now.timeZoneId(),
    ),
  );

/** Get current date string in a specific timezone */
export const getCurrentDateStringInTimezone = (timezone: string) =>
  Temporal.Now.plainDateISO(timezone ?? Temporal.Now.timeZoneId()).toString();

/**
 * Parse a stored datetime string (ISO 9075 in primary timezone, or ISO 8601 with Z) to epoch milliseconds.
 * Use when computing durations so the result is not affected by the user's browser timezone.
 */
export const storedDateTimeToEpochMilliseconds = (
  storedValue: string | null | undefined,
  primaryTimeZone: string,
): number | null => {
  if (storedValue == null || (typeof storedValue === 'string' && storedValue.trim() === '')) {
    return null;
  }
  try {
    const normalized = storedValue.replace(' ', 'T');
    if (/[Zz]$/.test(normalized)) {
      return Temporal.Instant.from(normalized).epochMilliseconds;
    }
    const plain = Temporal.PlainDateTime.from(normalized);
    return plain.toZonedDateTime(primaryTimeZone).epochMilliseconds;
  } catch {
    return null;
  }
};

/** Get current facility date object in facility timezone */
export const getFacilityNowDate = (
  primaryTimeZone: string,
  facilityTimeZone?: string | null,
): Date => {
  const tz = facilityTimeZone ?? primaryTimeZone;
  return new Date(getCurrentDateTimeStringInTimezone(tz).replace(' ', 'T'));
};

/**
 * Convert stored datetime (primary timezone) to display format (facility timezone).
 * Used when populating datetime-local inputs with existing values.
 */
export const toFacilityDateTime = (
  value: DateInput,
  primaryTimeZone: string,
  facilityTimeZone?: string | null,
): string | null => {
  if (value == null) return null;

  try {
    const displayTz = getDisplayTimezone(primaryTimeZone, facilityTimeZone);

    if (value instanceof Date) {
      if (!isValid(value)) return null;
      const instant = Temporal.Instant.fromEpochMilliseconds(value.getTime());
      return toDateTimeLocalFormat(
        instant.toZonedDateTimeISO(displayTz ?? Temporal.Now.timeZoneId()),
      );
    }

    if (isISO9075DateString(value)) {
      // Omit seconds to match toDateTimeLocalFormat and HTML datetime-local input values
      return `${value}T00:00`;
    }

    const plain = parseDateTimeString(value, primaryTimeZone);
    if (primaryTimeZone && displayTz) {
      return toDateTimeLocalFormat(plain.toZonedDateTime(primaryTimeZone).withTimeZone(displayTz));
    }

    return toDateTimeLocalFormat(plain);
  } catch (error) {
    logDateError('toFacilityDateTime', error, value, primaryTimeZone, facilityTimeZone);
    return null;
  }
};

/**
 * Convert input value (facility timezone) to storage format (primary timezone).
 * Used when saving datetime-local input values to the database.
 */
export const toStoredDateTime = (
  inputValue: string | null | undefined,
  primaryTimeZone: string,
  facilityTimeZone?: string | null,
): string | null => {
  if (!inputValue) return null;

  try {
    if (/[Zz]$/.test(inputValue)) {
      const instant = Temporal.Instant.from(inputValue.replace(' ', 'T'));
      const tz = primaryTimeZone ?? Temporal.Now.timeZoneId();
      return toISO9075DateTime(instant.toZonedDateTimeISO(tz));
    }

    const plain = parseDateTimeString(inputValue, primaryTimeZone);

    if (!primaryTimeZone) {
      return toISO9075DateTime(plain);
    }
    const inputTz = getDisplayTimezone(primaryTimeZone, facilityTimeZone);
    return toISO9075DateTime(plain.toZonedDateTime(inputTz).withTimeZone(primaryTimeZone));
  } catch (error) {
    logDateError('toStoredDateTime', error, inputValue, primaryTimeZone, facilityTimeZone);
    return null;
  }
};

export const getDayBoundaries = (
  date: string,
  primaryTimeZone: string,
  facilityTimeZone?: string | null,
) => {
  const start = toStoredDateTime(`${date}T00:00:00`, primaryTimeZone, facilityTimeZone);
  const end = toStoredDateTime(`${date}T23:59:59`, primaryTimeZone, facilityTimeZone);
  if (!start || !end) return null;
  return { start, end };
};

// --- Survey `Time` program data element (wall clock, no timezone in string) ---

export function isValidSurveyTimeBody(value: string | null | undefined): boolean {
  if (value == null) return false;
  const s = value.trim();
  if (s === '') return false;
  return PLAIN_TIME_PATTERN.test(s);
}

/**
 * Normalize user/import strings to `HH:mm:ss`, or `null` if empty/invalid.
 * Accepts `HH:mm:ss` (validated) or `HH:mm` (seconds padded to `:00`).
 */
export function parseSurveyTimeToHHmmss(input: string | null | undefined): string | null {
  const trimmed = input?.trim();
  if (!trimmed) return null;

  if (PLAIN_TIME_PATTERN.test(trimmed)) return trimmed;

  const hhmm = /^([01]\d|2[0-3]):([0-5]\d)$/;
  const match = trimmed.match(hhmm);
  if (match) {
    const [, hour, minute] = match;
    return `${hour}:${minute}:00`;
  }

  return null;
}

/** Format a JS Date as survey Time body (time-of-day only, no timezone in string). */
export function formatSurveyTimeFromDate(date: Date): string | null {
  if (!isValid(date)) return null;
  return dateFnsFormat(date, 'HH:mm:ss');
}
