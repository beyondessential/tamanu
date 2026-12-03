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
  return screen
    .getByTestId('datewrapper-5lb0')
    .textContent.replaceAll(String.fromCharCode(160), ' ');
};

describe('PatientHistory date cell for a pre-admission', () => {
  it('shows an active pre-admission as its planned admission date alone', async () => {
    const text = await renderHistory([preAdmission()]);
    expect(text).toContain('15/03/2026');
    expect(text).not.toContain('–');
    expect(text).not.toContain('Current');
    expect(text).not.toContain('02/01/2026');
  });

  it('shows an ended pre-admission as a range', async () => {
    const text = await renderHistory([preAdmission({ endDate: '2026-02-01 09:00:00' })]);
    expect(text).toContain('02/01/2026');
    expect(text).toContain('–');
    expect(text).toContain('01/02/2026');
  });
});
