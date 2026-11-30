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

const TRANSLATION_CONTEXT = {
  getTranslation: (_id, fallback) => fallback,
  getEnumTranslation: (_values, value) => value,
  updateStoredLanguage: () => {},
  storedLanguage: 'en',
  translations: {},
};

const PATIENT = { id: 'patient-1', markedForSync: true };

const preAdmission = overrides => ({
  id: 'encounter-1',
  encounterType: 'preAdmission',
  startDate: '2026-01-02 09:00:00',
  plannedAdmissionDate: '2026-03-15',
  facilityId: 'facility-1',
  facilityName: 'Test facility',
  ...overrides,
});

const renderHistory = async rows => {
  encounters.rows = rows;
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
  await waitFor(() => expect(screen.getAllByTestId('datewrapper-5lb0').length).toBe(1));
};

describe('PatientHistory type cell for a pre-admission', () => {
  it('marks a cancelled pre-admission as cancelled', async () => {
    await renderHistory([preAdmission({ endDate: '2026-02-01 09:00:00' })]);
    expect(screen.getByText('Pre-admission (cancelled)')).toBeTruthy();
  });

  it('does not mark an active pre-admission as cancelled', async () => {
    await renderHistory([preAdmission()]);
    expect(screen.queryByText(/cancelled/)).toBeNull();
  });

  it('does not mark another ended encounter as cancelled', async () => {
    await renderHistory([
      preAdmission({ encounterType: 'admission', endDate: '2026-02-01 09:00:00' }),
    ]);
    expect(screen.queryByText(/cancelled/)).toBeNull();
  });
});
