import React, { useCallback, useMemo, useRef, useState } from 'react';
import styled from 'styled-components';
import { DatePicker } from '@mui/x-date-pickers/DatePicker';
import { DateTimePicker } from '@mui/x-date-pickers/DateTimePicker';
import { TimePicker } from '@mui/x-date-pickers/TimePicker';
import { PickersDay } from '@mui/x-date-pickers/PickersDay';
import Popper from '@mui/material/Popper';
import Button from '@mui/material/Button';
import KeyboardArrowLeftIcon from '@mui/icons-material/KeyboardArrowLeft';
import KeyboardArrowRightIcon from '@mui/icons-material/KeyboardArrowRight';
import { Box } from '@material-ui/core';
import { addDays, format as dateFnsFormat, isValid, isSameDay, parse } from 'date-fns';

import { getNumericDatePattern, parseDate } from '@tamanu/utils/dateTime';
import { TAMANU_COLORS } from '../../constants';
import { DefaultIconButton } from '../Button';
import { TextInput } from './TextField';
import { useDateTimeIfAvailable } from '../../contexts/DateTimeContext';
import { useTranslation } from '../../contexts/TranslationContext';

/*
 * DateInput wraps MUI DatePicker/DateTimePicker/TimePicker.
 *
 * Values are strings in, strings out — onChange emits { target: { value, name } }.
 *
 * Timezone support (via DateTimeContext):
 *   - Today highlight, referenceDate and the Today/Now button resolve the current
 *     date/time in the facility timezone (getFacilityNowDate from context).
 *   - `useTimezone` (datetime-local only) converts between facility and primary
 *     timezones on read/write using toFacilityDateTime / toStoredDateTime.
 *   - Without a DateTimeContext falls back to local time.
 */

const DATETIME_LOCAL_FORMAT = "yyyy-MM-dd'T'HH:mm";

const USER_INPUT_FORMATS = /** @type {const} */ ([
  'dd/MM/yyyy hh:mm a',
  'dd/MM/yyyy HH:mm',
  'dd/MM/yyyy',
  'HH:mm',
  'HH:mm:ss',
]);

// Parses a string value to Date, trying explicit formats before the generic parser
function parseValue(value, primaryFormat, referenceDate) {
  if (!value) return null;
  const formats = primaryFormat ? [primaryFormat, ...USER_INPUT_FORMATS] : USER_INPUT_FORMATS;
  for (const fmt of formats) {
    const date = parse(value, fmt, referenceDate);
    if (isValid(date)) return date;
  }
  try {
    return parseDate(value);
  } catch {
    return null;
  }
}

const StyledPopper = styled(({ popperOptions, ...props }) => (
  <Popper
    {...props}
    placement="top-start"
    popperOptions={{
      ...popperOptions,
      modifiers: [
        ...(popperOptions?.modifiers || []),
        {
          name: 'flip',
          enabled: true,
          options: { fallbackPlacements: ['top-start', 'bottom-start'], rootBoundary: 'viewport' },
        },
        {
          name: 'preventOverflow',
          enabled: true,
          options: { rootBoundary: 'viewport', altAxis: true, padding: 8 },
        },
      ],
    }}
  />
))`
  z-index: 1500;

  .MuiPickersCalendarHeader-root {
    margin-top: 8px;
    min-height: unset;
  }

  .MuiDayCalendar-slideTransition {
    min-height: 220px;
  }

  .MuiMultiSectionDigitalClockSection-root {
    max-height: 310px;
    scrollbar-width: thin;

    &::-webkit-scrollbar {
      width: 4px;
    }
    &::-webkit-scrollbar-thumb {
      background: rgba(0, 0, 0, 0.2);
      border-radius: 2px;
    }
  }

  .MuiMultiSectionDigitalClockSection-root:last-child {
    max-height: unset;
    overflow: visible;
  }

  .MuiMultiSectionDigitalClockSection-item {
    font-size: 0.85rem;
    padding: 4px 8px;
    min-height: unset;
  }

  .MuiYearCalendar-root {
    max-height: 240px;
    width: 270px;
  }

  .MuiPickersYear-yearButton {
    font-size: 0.8rem;
    height: 28px;
    margin: 2px 0;
  }

  .MuiPickersYear-yearButton.Mui-selected,
  .MuiPickersDay-root.Mui-selected,
  .MuiMultiSectionDigitalClockSection-item.Mui-selected {
    background-color: #326699 !important;
  }
`;

const ActionBarContainer = styled.div`
  display: flex;
  justify-content: flex-end;
  padding: 4px 8px;
  gap: 4px;

  .MuiButton-root {
    font-size: 0.8rem;
    padding: 4px 10px;
    min-width: unset;
    color: ${props => props.theme.palette.primary.main};
    text-transform: none;
    font-weight: 500;
  }
`;

const TimezoneActionBar = ({
  onClear,
  onSetToday,
  todayLabel,
  clearLabel,
  actions = [],
  className,
}) => {
  if (!actions?.length) return null;
  return (
    <ActionBarContainer className={className}>
      {actions.includes('clear') && (
        <Button onClick={onClear} size="small" variant="text">
          {clearLabel}
        </Button>
      )}
      {actions.includes('today') && (
        <Button onClick={onSetToday} size="small" variant="text">
          {todayLabel}
        </Button>
      )}
    </ActionBarContainer>
  );
};

// Overrides the MUI "today" dot indicator to highlight the facility timezone's
// today instead of the browser's local date.
const TimezoneDay = React.memo(({ todayInTimezone, day, ...other }) => {
  const isToday = !!(day && todayInTimezone && isSameDay(day, todayInTimezone));
  return <PickersDay {...other} day={day} today={isToday} />;
});

// What the user sees in the text field
const getDisplayFormat = (type, locale) => {
  if (type === 'time') return 'hh:mm a';
  const datePattern = getNumericDatePattern(locale);
  return type === 'datetime-local' ? `${datePattern} hh:mm a` : datePattern;
};

// What gets emitted via onChange (ISO 9075 compatible for DB storage)
const OUTPUT_FORMATS = {
  date: 'yyyy-MM-dd',
  'datetime-local': 'yyyy-MM-dd HH:mm:ss',
  time: 'HH:mm:ss',
};

const ACTION_BAR_ACTIONS = ['today', 'clear'];

const PICKER_SLOTS = {
  actionBar: TimezoneActionBar,
  textField: TextInput,
  popper: StyledPopper,
  day: TimezoneDay,
};

const OPEN_PICKER_BUTTON_SX = { padding: '2px', marginRight: '-4px' };
const OPEN_PICKER_BUTTON_SX_DISABLED = { ...OPEN_PICKER_BUTTON_SX, display: 'none' };
const OPEN_PICKER_ICON_SX = { fontSize: '1.15rem', color: TAMANU_COLORS.primary };
const EMPTY_INPUT_PROPS = {};

// Returns a shallowly-stable reference: only changes identity when the object's
// shallow content changes, preventing useMemo from recomputing when the caller
// passes a rest-spread object that is always a new reference.
function useShallowStableValue(value) {
  const ref = useRef(value);
  const prev = ref.current;
  const keys = Object.keys(value);
  if (keys.length !== Object.keys(prev).length || keys.some(k => value[k] !== prev[k])) {
    ref.current = value;
  }
  return ref.current;
}

export const DateInput = ({
  type = 'date',
  value,
  format = 'yyyy-MM-dd',
  onChange,
  name,
  max = '2100-12-31',
  min,
  arrows = false,
  inputProps = EMPTY_INPUT_PROPS,
  useTimezone = false,
  disabled,
  error,
  helperText,
  ['data-testid']: dataTestId,
  ...props
}) => {
  const stableExtraProps = useShallowStableValue(props);
  const dateTime = useDateTimeIfAvailable();
  const { getTranslation } = useTranslation();
  const shouldUseTimezone = useTimezone && type === 'datetime-local' && dateTime != null;
  const { toFacilityDateTime, toStoredDateTime, getFacilityNowDate } = dateTime ?? {};

  // Facility "now" used for today highlight, referenceDate, and the Today/Now button
  const todayDate = useMemo(() => getFacilityNowDate?.() ?? new Date(), [getFacilityNowDate]);

  // Convert stored string value → Date for the picker.
  // With timezone: stored primary TZ → facility TZ → Date.
  // Without: parse the storage-format string directly.
  const dateValue = useMemo(() => {
    if (!value) return null;
    if (shouldUseTimezone && toFacilityDateTime) {
      const facilityValue = toFacilityDateTime(value);
      return facilityValue ? parseValue(facilityValue, DATETIME_LOCAL_FORMAT, todayDate) : null;
    }
    return parseValue(value, format, todayDate);
  }, [value, format, shouldUseTimezone, toFacilityDateTime, todayDate]);

  const emitChange = useCallback(
    val => onChange({ target: { value: val, name } }),
    [onChange, name],
  );

  // Reverse of dateValue: Date → storage string.
  // With timezone: Date → facility TZ string → primary TZ for DB.
  const handleChange = useCallback(
    date => {
      if (!date || !isValid(date)) {
        emitChange('');
        return;
      }

      let outputValue;
      if (shouldUseTimezone && toStoredDateTime) {
        outputValue = toStoredDateTime(dateFnsFormat(date, DATETIME_LOCAL_FORMAT));
      } else {
        outputValue = dateFnsFormat(date, OUTPUT_FORMATS[type] || OUTPUT_FORMATS.date);
      }

      if (!outputValue || outputValue === 'Invalid date') {
        emitChange('');
        return;
      }

      emitChange(outputValue);
    },
    [emitChange, type, shouldUseTimezone, toStoredDateTime],
  );

  const [open, setOpen] = useState(false);
  const handleOpen = useCallback(() => setOpen(true), []);
  const handleClose = useCallback(() => setOpen(false), []);
  const handleSetToday = useCallback(() => {
    handleChange(getFacilityNowDate?.() ?? new Date());
    setOpen(false);
  }, [handleChange, getFacilityNowDate]);

  const handleClear = useCallback(() => {
    emitChange('');
    setOpen(false);
  }, [emitChange]);

  const handleKeyDown = useCallback(
    e => {
      if (e.key === 'c' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        handleSetToday();
      }
    },
    [handleSetToday],
  );

  const locale = dateTime?.locale;
  const displayFormat = useMemo(() => getDisplayFormat(type, locale), [type, locale]);

  // MUI pickers don't always fire onChange for manually typed text, so we
  // parse + commit on blur to ensure typed values are captured.
  const handleTextBlur = useCallback(
    e => {
      const text = e.target.value?.trim();
      if (!text) return;
      const parsed = parseValue(text, displayFormat, todayDate);
      if (parsed) handleChange(parsed);
    },
    [displayFormat, handleChange, todayDate],
  );

  // min/max bounds need the same timezone conversion as the value itself
  const parseDateBound = useCallback(
    bound => {
      if (!bound) return undefined;
      if (shouldUseTimezone && toFacilityDateTime) {
        const converted = toFacilityDateTime(bound);
        if (converted) return parseValue(converted, DATETIME_LOCAL_FORMAT, todayDate);
      }
      return parseValue(bound, format, todayDate);
    },
    [format, shouldUseTimezone, toFacilityDateTime, todayDate],
  );

  const maxDate = useMemo(() => parseDateBound(max), [parseDateBound, max]);
  const minDate = useMemo(() => parseDateBound(min), [parseDateBound, min]);

  const localeText = useMemo(
    () => ({
      fieldDayPlaceholder: () => getTranslation('date.placeholder.day', 'dd'),
      fieldMonthPlaceholder: () => getTranslation('date.placeholder.month', 'mm'),
      fieldYearPlaceholder: () => getTranslation('date.placeholder.year', 'yyyy'),
      // Figure dashes below
      fieldHoursPlaceholder: () => getTranslation('date.placeholder.hours', '‒‒'),
      fieldMinutesPlaceholder: () => getTranslation('date.placeholder.minutes', '‒‒'),
      fieldMeridiemPlaceholder: () => getTranslation('date.placeholder.meridiem', '‒‒'),
    }),
    [getTranslation],
  );

  const slotProps = useMemo(
    () => ({
      actionBar: {
        actions: ACTION_BAR_ACTIONS,
        onSetToday: handleSetToday,
        onClear: handleClear,
        todayLabel:
          type === 'time'
            ? getTranslation('date.now', 'Now')
            : getTranslation('date.today', 'Today'),
        clearLabel: getTranslation('date.clear', 'Clear'),
      },
      textField: {
        name,
        'data-testid': dataTestId,
        error,
        helperText,
        inputProps,
        onBlur: handleTextBlur,
        onKeyDown: handleKeyDown,
        ...stableExtraProps,
      },
      day: {
        todayInTimezone: todayDate,
      },
      openPickerButton: {
        sx: disabled ? OPEN_PICKER_BUTTON_SX_DISABLED : OPEN_PICKER_BUTTON_SX,
      },
      openPickerIcon: {
        sx: OPEN_PICKER_ICON_SX,
      },
    }),
    [
      handleSetToday,
      handleClear,
      type,
      getTranslation,
      name,
      dataTestId,
      error,
      helperText,
      inputProps,
      handleTextBlur,
      handleKeyDown,
      stableExtraProps,
      todayDate,
      disabled,
    ],
  );

  const commonProps = {
    value: dateValue,
    onChange: handleChange,
    open,
    onOpen: handleOpen,
    onClose: handleClose,
    referenceDate: todayDate,
    format: displayFormat,
    disabled,
    localeText,
    slots: PICKER_SLOTS,
    slotProps,
  };

  let picker;
  switch (type) {
    case 'time':
      picker = <TimePicker {...commonProps} timeSteps={{ minutes: 1 }} />;
      break;
    case 'datetime-local':
      picker = (
        <DateTimePicker
          {...commonProps}
          maxDateTime={maxDate}
          minDateTime={minDate}
          timeSteps={{ minutes: 1 }}
        />
      );
      break;
    default:
      picker = <DatePicker {...commonProps} maxDate={maxDate} minDate={minDate} />;
      break;
  }

  if (arrows) {
    return (
      <Box display="flex" alignContent="center" data-testid="box-13xp">
        <DefaultIconButton
          aria-label={getTranslation('general.date.previousDay', 'Previous day')}
          onClick={() => handleChange(addDays(dateValue || todayDate, -1))}
          disabled={disabled}
          data-testid="defaulticonbutton-1fiy"
        >
          <KeyboardArrowLeftIcon data-testid="keyboardarrowlefticon-fn4i" />
        </DefaultIconButton>
        {picker}
        <DefaultIconButton
          aria-label={getTranslation('general.date.nextDay', 'Next day')}
          onClick={() => handleChange(addDays(dateValue || todayDate, 1))}
          disabled={disabled}
          data-testid="defaulticonbutton-rmeh"
        >
          <KeyboardArrowRightIcon data-testid="keyboardarrowrighticon-9tyl" />
        </DefaultIconButton>
      </Box>
    );
  }

  return picker;
};

export const TimeInput = props => <DateInput type="time" format="HH:mm" {...props} />;

export const DateTimeInput = ({ useTimezone = true, ...props }) => (
  <DateInput
    type="datetime-local"
    format={DATETIME_LOCAL_FORMAT}
    // Stop mui rendering ~8000 year buttons if the user clicks the year picker, the user can still enter a date beyond that
    maxDate="2100-12-31T00:00"
    max="9999-12-31T00:00"
    useTimezone={useTimezone}
    {...props}
  />
);

export const DateField = ({ field, ...props }) => (
  <DateInput name={field.name} value={field.value} onChange={field.onChange} {...props} />
);

export const TimeField = ({ field, ...props }) => (
  <TimeInput name={field.name} value={field.value} onChange={field.onChange} {...props} />
);

export const DateTimeField = ({ field, ...props }) => (
  <DateTimeInput name={field.name} value={field.value} onChange={field.onChange} {...props} />
);
