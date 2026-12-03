import * as React from 'react';
import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import { AdapterDateFns } from '@mui/x-date-pickers/AdapterDateFns';
import { AuthContext, DateInput, DateTimeProvider, SettingsContext } from '@tamanu/ui-components';
import { renderElementWithTranslatedText } from '../../helpers';

const renderDateInput = (dateTimeLocale, props) => {
  const onChange = vi.fn();
  renderElementWithTranslatedText(
    <AuthContext.Provider value={{}}>
      <SettingsContext.Provider value={{ getSetting: () => undefined }}>
        <DateTimeProvider primaryTimeZone="Pacific/Auckland" dateTimeLocale={dateTimeLocale}>
          <LocalizationProvider dateAdapter={AdapterDateFns}>
            <DateInput name="date" onChange={onChange} data-testid="date" {...props} />
          </LocalizationProvider>
        </DateTimeProvider>
      </SettingsContext.Provider>
    </AuthContext.Provider>,
  );
  return { input: screen.getByRole('textbox'), onChange };
};

describe('DateInput locale', () => {
  it('shows the date in the locale field order', () => {
    expect(renderDateInput('en-US', { value: '2024-05-06' }).input.value).toBe('05/06/2024');
  });

  it('shows the date day-first for a day-first locale', () => {
    expect(renderDateInput('en-GB', { value: '2024-05-06' }).input.value).toBe('06/05/2024');
  });

  it('reads typed text in the locale field order on blur', () => {
    const { input, onChange } = renderDateInput('en-US', { value: '' });
    fireEvent.blur(input, { target: { value: '05/07/2024' } });
    expect(onChange).toHaveBeenLastCalledWith({ target: { value: '2024-05-07', name: 'date' } });
  });
});
