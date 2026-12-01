import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider } from 'styled-components';
import { createTheme } from '@material-ui/core/styles';
import { AdapterDateFns } from '@mui/x-date-pickers/AdapterDateFns';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import * as yup from 'yup';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { updateEncounter, settings, stableApi, stableSuggester } = vi.hoisted(() => ({
  updateEncounter: vi.fn(async () => ({})),
  stableApi: { get: async () => [] },
  stableSuggester: {
    fetchSuggestions: async () => [],
    fetchCurrentOption: async () => undefined,
  },
  settings: { 'features.patientPlannedMove': false },
}));

vi.mock('../../../app/api/mutations/useEncounterMutation', () => ({
  useUpdateEncounterMutation: () => ({ mutateAsync: updateEncounter }),
}));
vi.mock('../../../app/api', async () => ({
  ...(await vi.importActual('../../../app/api')),
  useApi: () => stableApi,
  useSuggester: () => stableSuggester,
}));
vi.mock('../../../app/contexts/Auth', async () => ({
  ...(await vi.importActual('../../../app/contexts/Auth')),
  useAuth: () => ({ ability: { can: () => true }, facilityId: 'facility-1' }),
}));
vi.mock('../../../app/contexts/Settings', () => ({
  useSettings: () => ({ getSetting: key => settings[key] }),
}));
// The area and location pickers query the server; stand in two plain inputs for them
vi.mock('../../../app/components/Field/LocationField', () => ({
  LocalisedLocationField: ({ field, groupValue, onGroupChange, required, autofill }) => (
    <>
      <input
        aria-label="Area"
        data-required={String(required)}
        data-autofill={String(autofill)}
        value={groupValue ?? ''}
        onChange={event => onGroupChange(event.target.value)}
      />
      <input
        aria-label="Location"
        value={field.value ?? ''}
        onChange={event =>
          field.onChange({ target: { name: field.name, value: event.target.value } })
        }
      />
    </>
  ),
  LocationAvailabilityWarningMessage: () => null,
}));

import { SettingsContext, DateTimeProvider, AuthContext } from '@tamanu/ui-components';
import { TranslationProvider } from '../../../app/contexts/Translation';
import { MoveModal, getFormProps } from '../../../app/views/patients/components/MoveModal';

const TRANSLATION_CONTEXT = {
  getTranslation: (_id, fallback) => fallback,
  getEnumTranslation: (_values, value) => value,
  updateStoredLanguage: () => {},
  storedLanguage: 'en',
  translations: {},
};

const preAdmission = {
  id: 'encounter-1',
  encounterType: 'preAdmission',
  examinerId: 'clinician-1',
  departmentId: 'department-1',
  patientBillingTypeId: 'billing-1',
  locationId: 'location-preadmission-facility-1',
  diets: [{ id: 'diet-1' }],
};

const renderModal = ({ encounter = preAdmission } = {}) =>
  render(
    <LocalizationProvider dateAdapter={AdapterDateFns}>
      <QueryClientProvider client={new QueryClient()}>
        <ThemeProvider theme={createTheme({})}>
          <AuthContext.Provider value={{ primaryTimeZone: 'Pacific/Auckland' }}>
            <SettingsContext.Provider value={{ getSetting: key => settings[key] }}>
              <DateTimeProvider>
                <TranslationProvider value={TRANSLATION_CONTEXT}>
                  <MoveModal
                    open
                    onClose={() => {}}
                    encounter={encounter}
                    newEncounterType="admission"
                  />
                </TranslationProvider>
              </DateTimeProvider>
            </SettingsContext.Provider>
          </AuthContext.Provider>
        </ThemeProvider>
      </QueryClientProvider>
    </LocalizationProvider>,
  );

describe('MoveModal form for a pre-admission', () => {
  const formProps = () =>
    getFormProps({
      encounter: preAdmission,
      enablePatientMoveActions: false,
      isAdmittingToHospital: true,
      getCurrentDateTime: () => '2026-03-15T09:30',
      getLocalisedSchema: () => yup.string(),
    });

  it('starts with no location, the time of transfer now, and the existing details prefilled', () => {
    const { initialValues } = formProps();
    expect(initialValues.locationId).toBeUndefined();
    expect(initialValues.locationGroupId).toBeUndefined();
    expect(initialValues.submittedTime).toBe('2026-03-15T09:30');
    expect(initialValues).toMatchObject({
      examinerId: 'clinician-1',
      departmentId: 'department-1',
      patientBillingTypeId: 'billing-1',
      dietIds: JSON.stringify(['diet-1']),
    });
  });

  it('requires area, location and time of transfer', async () => {
    const { initialValues, validationSchema } = formProps();
    const empty = { ...initialValues, submittedTime: '' };
    await expect(validationSchema.validate(empty, { abortEarly: false })).rejects.toMatchObject({
      inner: expect.arrayContaining([
        expect.objectContaining({ path: 'locationGroupId' }),
        expect.objectContaining({ path: 'locationId' }),
        expect.objectContaining({ path: 'submittedTime' }),
      ]),
    });
    await expect(
      validationSchema.validate(
        { ...initialValues, locationGroupId: 'group-1', locationId: 'location-1' },
        { abortEarly: false },
      ),
    ).resolves.toBeTruthy();
  });
});

describe('MoveModal submission from a pre-admission', () => {
  beforeEach(() => updateEncounter.mockClear());

  it.each([false, true])(
    'submits locationId and submittedTime, never plannedLocationId, with planned moves %s',
    async plannedMoveEnabled => {
      settings['features.patientPlannedMove'] = plannedMoveEnabled;
      renderModal();

      // Area and location are required and start empty, and the plan-or-finalise choice is absent
      expect(screen.getByLabelText('Area').value).toBe('');
      expect(screen.getByLabelText('Location').value).toBe('');
      expect(screen.getByLabelText('Area').dataset.required).toBe('true');
      expect(screen.getByLabelText('Area').dataset.autofill).toBe('false');
      expect(screen.queryByText('Plan move')).toBeNull();

      fireEvent.change(screen.getByLabelText('Area'), { target: { value: 'group-1' } });
      fireEvent.change(screen.getByLabelText('Location'), { target: { value: 'location-1' } });
      fireEvent.click(screen.getByRole('button', { name: 'Admit to hospital' }));

      await waitFor(() => expect(updateEncounter).toHaveBeenCalledTimes(1));
      const [body] = updateEncounter.mock.calls[0];
      expect(body).toMatchObject({
        encounterType: 'admission',
        locationId: 'location-1',
        examinerId: 'clinician-1',
        departmentId: 'department-1',
      });
      expect(body.submittedTime).toBeTruthy();
      expect(body).not.toHaveProperty('plannedLocationId');
      expect(body).not.toHaveProperty('locationGroupId');
    },
  );
});

describe('MoveModal layout for admitting a pre-admission', () => {
  beforeEach(() => {
    settings['features.patientPlannedMove'] = false;
  });

  it('puts Time of transfer above Patient care and words the location section for confirming', () => {
    renderModal();

    const timeOfTransfer = screen.getByText('Time of transfer');
    const patientCare = screen.getByText('Patient care');
    expect(
      timeOfTransfer.compareDocumentPosition(patientCare) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    expect(screen.getByText('Location')).toBeTruthy();
    expect(screen.getByText('Confirm or select the patient location below.')).toBeTruthy();
    expect(screen.queryByText('Move location')).toBeNull();
    expect(screen.queryByText('Select new patient location.')).toBeNull();
  });

  it('keeps the move wording and adds no Time of transfer for another type being admitted', () => {
    renderModal({ encounter: { ...preAdmission, encounterType: 'triage' } });

    expect(screen.getByText('Move location')).toBeTruthy();
    expect(screen.getByText('Select new patient location.')).toBeTruthy();
    expect(screen.queryByText('Confirm or select the patient location below.')).toBeNull();
    expect(screen.queryByText('Time of transfer')).toBeNull();
  });
});
