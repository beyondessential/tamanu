import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider } from 'styled-components';
import { createTheme } from '@material-ui/core/styles';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../app/api/queries/useEncounterDischargeQuery', () => ({
  useEncounterDischargeQuery: () => ({ data: { id: 'discharge-1' } }),
}));
vi.mock('../../../app/api/queries/useEncounterDischargeDraftQuery', () => ({
  useEncounterDischargeDraftQuery: () => ({ data: null }),
}));
vi.mock('../../../app/contexts/Auth', async () => ({
  ...(await vi.importActual('../../../app/contexts/Auth')),
  useAuth: () => ({ ability: { can: () => true }, facilityId: 'facility-1' }),
}));
vi.mock('../../../app/utils/usePatientNavigation', () => ({
  usePatientNavigation: () => ({ navigateToSummary: () => {} }),
}));
// The modals are covered on their own; here only which actions are offered matters
vi.mock('../../../app/views/patients/components/MoveModal', () => ({
  MoveModal: ({ open, newEncounterType }) =>
    open ? <div data-testid="move-modal">{newEncounterType}</div> : null,
}));
vi.mock('../../../app/views/patients/components/EditEncounterModal', () => ({
  EditEncounterModal: () => null,
}));
vi.mock('../../../app/views/patients/components/CancelPreAdmissionModal', () => ({
  CancelPreAdmissionModal: () => null,
}));
vi.mock('../../../app/components/DischargeModal', () => ({ DischargeModal: () => null }));
vi.mock('../../../app/components/PatientPrinting/modals/EncounterRecordModal', () => ({
  EncounterRecordModal: () => null,
}));

import { AuthContext, SettingsContext } from '@tamanu/ui-components';
import { TranslationProvider } from '../../../app/contexts/Translation';
import { EncounterActions } from '../../../app/views/patients/components/EncounterActions';

const TRANSLATION_CONTEXT = {
  getTranslation: (_id, fallback) => fallback,
  getEnumTranslation: (_values, value) => value,
  updateStoredLanguage: () => {},
  storedLanguage: 'en',
  translations: {},
};

const renderActions = encounter =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ThemeProvider theme={createTheme({})}>
        <AuthContext.Provider value={{ ability: { can: () => true } }}>
          <SettingsContext.Provider value={{ getSetting: () => undefined }}>
            <TranslationProvider value={TRANSLATION_CONTEXT}>
              <EncounterActions encounter={encounter} />
            </TranslationProvider>
          </SettingsContext.Provider>
        </AuthContext.Provider>
      </ThemeProvider>
    </QueryClientProvider>,
  );

const buttonNames = () => screen.getAllByRole('button').map(button => button.textContent);
const openMenu = () => fireEvent.click(screen.getByTestId('stylediconbutton-szh8'));
const menuItemNames = () => screen.getAllByRole('menuitem').map(item => item.textContent);

const encounter = overrides => ({
  id: 'encounter-1',
  encounterType: 'preAdmission',
  patientId: 'patient-1',
  ...overrides,
});

describe('EncounterActions for a pre-admission', () => {
  it('offers only Admit to hospital, with Edit and Cancel in the menu', () => {
    renderActions(encounter());
    expect(buttonNames()).toEqual(['Admit to hospital', '']);
    openMenu();
    expect(menuItemNames()).toEqual(['Edit encounter details', 'Cancel pre-admission']);
  });

  it('opens the move modal for an admission from Admit to hospital', () => {
    renderActions(encounter());
    fireEvent.click(screen.getByRole('button', { name: 'Admit to hospital' }));
    expect(screen.getByTestId('move-modal').textContent).toBe('admission');
  });

  it('offers only Encounter record once cancelled', () => {
    renderActions(encounter({ endDate: '2026-02-01 09:00:00' }));
    expect(buttonNames()).toEqual(['Encounter record']);
  });
});

describe('EncounterActions for an admission', () => {
  it('still offers Prepare discharge, Move patient and its menu', () => {
    renderActions(encounter({ encounterType: 'admission' }));
    expect(buttonNames()).toEqual(['Prepare discharge', 'Move patient', '']);
    openMenu();
    expect(menuItemNames()).toEqual(['Edit encounter details', 'Encounter progress record']);
  });
});
