import * as React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider } from 'styled-components';
import { createTheme } from '@material-ui/core/styles';
import { describe, expect, it, vi } from 'vitest';

const { encounters, stableApi } = vi.hoisted(() => {
  const encounters = { rows: [] };
  return {
    encounters,
    stableApi: {
      get: async () => ({ data: encounters.rows, count: encounters.rows.length }),
      post: async () => ({}),
    },
  };
});

vi.mock('@tamanu/ui-components', async () => ({
  ...(await vi.importActual('@tamanu/ui-components')),
  useApi: () => stableApi,
}));

vi.mock('../../app/contexts/Auth', async () => ({
  ...(await vi.importActual('../../app/contexts/Auth')),
  useAuth: () => ({ ability: { can: () => true }, facilityId: 'facility-1' }),
}));

import { AuthContext, DateTimeProvider, SettingsContext } from '@tamanu/ui-components';
import { PatientSearchParametersProvider } from '../../app/contexts/PatientViewSearchParameters';
import { TranslationProvider } from '../../app/contexts/Translation';
import { PatientHistory } from '../../app/components/PatientHistory';
import { Colors } from '../../app/constants/styles';
import { PATIENT_STATUS_COLORS, PATIENT_STATUS } from '../../app/constants';

const TRANSLATION_CONTEXT = {
  getTranslation: (_id, fallback) => fallback,
  getEnumTranslation: (_values, value) => value,
  updateStoredLanguage: () => {},
  storedLanguage: 'en',
  translations: {},
};

const PATIENT = { id: 'patient-1', markedForSync: true };

const row = encounterType => ({
  id: 'encounter-1',
  encounterType,
  startDate: '2026-01-02 09:00:00',
  plannedAdmissionDate: '2026-03-15',
  facilityId: 'facility-1',
  facilityName: 'Test facility',
});

const renderIndicator = async encounterType => {
  encounters.rows = [row(encounterType)];
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ThemeProvider theme={createTheme({})}>
        <AuthContext.Provider value={{ primaryTimeZone: 'Pacific/Auckland' }}>
          <SettingsContext.Provider
            value={{ getSetting: key => (key === 'dateTimeLocale' ? 'en-AU' : undefined) }}
          >
            <DateTimeProvider>
              <TranslationProvider value={TRANSLATION_CONTEXT}>
                <MemoryRouter>
                  <PatientSearchParametersProvider>
                    <PatientHistory patient={PATIENT} onItemClick={() => {}} />
                  </PatientSearchParametersProvider>
                </MemoryRouter>
              </TranslationProvider>
            </DateTimeProvider>
          </SettingsContext.Provider>
        </AuthContext.Provider>
      </ThemeProvider>
    </QueryClientProvider>,
  );
  await waitFor(() => expect(screen.getAllByTestId('statusindicator-c389').length).toBe(1));
  return getComputedStyle(screen.getByTestId('statusindicator-c389'));
};

describe('PatientHistory status indicator', () => {
  it('draws an outlined white bar for a type with no patient status', async () => {
    const style = await renderIndicator('vaccination');
    expect(style.backgroundColor).toBe(toRgb(Colors.white));
    expect(style.borderWidth || style.border).toContain('1px');
    expect(style.border.toLowerCase()).toContain(Colors.primary.toLowerCase());
  });

  it('draws a solid pink bar for a pre-admission', async () => {
    const style = await renderIndicator('preAdmission');
    expect(style.backgroundColor).toBe(toRgb(Colors.pink));
  });

  it('draws a solid bar in the status colour for an admission', async () => {
    const style = await renderIndicator('admission');
    expect(style.backgroundColor).toBe(toRgb(PATIENT_STATUS_COLORS[PATIENT_STATUS.INPATIENT]));
  });
});

function toRgb(hex) {
  const el = document.createElement('div');
  el.style.color = hex;
  return el.style.color;
}
