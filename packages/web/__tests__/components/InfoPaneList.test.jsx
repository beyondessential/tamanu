import * as React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider } from 'styled-components';
import { describe, expect, it, vi } from 'vitest';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import { AdapterDateFns } from '@mui/x-date-pickers/AdapterDateFns';
import { AuthContext, DateTimeProvider, SettingsContext } from '@tamanu/ui-components';
import { TranslationProvider } from '../../app/contexts/Translation';
import { createQueryClient, createStubTheme } from '../helpers';

const CONDITIONS = [
  {
    id: 'condition-1',
    conditionId: 'diag-1',
    condition: { id: 'diag-1', name: 'Asthma' },
    recordedDate: '2026-01-01 00:00:00',
    resolved: false,
  },
  {
    id: 'condition-2',
    conditionId: 'diag-2',
    condition: { id: 'diag-2', name: 'Gout' },
    recordedDate: '2026-01-02 00:00:00',
    resolved: true,
  },
];

const { put, del } = vi.hoisted(() => ({
  put: vi.fn(async () => ({})),
  del: vi.fn(async () => ({})),
}));

vi.mock('../../app/api', () => ({
  useApi: () => ({
    get: async endpoint =>
      String(endpoint).startsWith('suggestions/') ? { name: 'A Clinician' } : { data: CONDITIONS },
    put,
    delete: del,
  }),
}));
vi.mock('../../app/contexts/Patient', () => ({
  usePatient: () => ({ patient: { id: 'patient-1' } }),
}));
vi.mock('../../app/contexts/Auth', () => ({
  useAuth: () => ({ ability: { can: () => true } }),
}));
vi.mock('../../app/contexts/NoteModal', () => ({
  useNoteModal: () => ({ isNoteModalOpen: false }),
}));

import { InfoPaneList } from '../../app/components/PatientInfoPane/InfoPaneList';
import { OngoingConditionDetails } from '../../app/components/PatientInfoPane/paneItemDetails';
import { OngoingConditionForm } from '../../app/forms/OngoingConditionForm';

const translationContext = {
  getTranslation: (_id, fallback) => fallback,
  updateStoredLanguage: () => {},
  storedLanguage: 'en',
  translations: {},
};

const renderConditions = ({ readonly = false } = {}) =>
  render(
    <QueryClientProvider client={createQueryClient()}>
      <ThemeProvider theme={createStubTheme()}>
        <TranslationProvider value={translationContext}>
          <AuthContext.Provider value={{ primaryTimeZone: 'Pacific/Auckland' }}>
            <SettingsContext.Provider value={{ getSetting: () => undefined }}>
              <DateTimeProvider>
                <LocalizationProvider dateAdapter={AdapterDateFns}>
                  <InfoPaneList
                    id="conditions"
                    patient={{ id: 'patient-1' }}
                    readonly={readonly}
                    title="Ongoing conditions"
                    endpoint="ongoingCondition"
                    getEndpoint="patient/patient-1/conditions"
                    Form={OngoingConditionForm}
                    getName={({ condition }) => condition.name}
                    ItemDetails={OngoingConditionDetails}
                  />
                </LocalizationProvider>
              </DateTimeProvider>
            </SettingsContext.Provider>
          </AuthContext.Provider>
        </TranslationProvider>
      </ThemeProvider>
    </QueryClientProvider>,
  );

const isBefore = (first, second) =>
  Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING);

describe('InfoPaneList', () => {
  it('opens the add form above the existing items', async () => {
    renderConditions();
    const firstRow = await screen.findByTestId('listitem-adip-0');

    fireEvent.click(screen.getByTestId('addbutton-b0ln'));

    expect(isBefore(screen.getByTestId('collapse-qeou'), firstRow)).toBe(true);
  });

  it('opens the edit form in the item’s own place in the list', async () => {
    renderConditions();
    fireEvent.click(await screen.findByTestId('listitem-adip-1'));
    fireEvent.click(screen.getByTestId('infopaneitemdetails-edit'));

    const firstItem = screen.getByTestId('listitem-adip-0').closest('li');
    const secondItem = screen.getByTestId('listitem-adip-1').closest('li');
    expect(within(secondItem).getByTestId('collapse-0a33')).toBeTruthy();
    expect(within(firstItem).queryByTestId('collapse-0a33')).toBeNull();
  });

  it('offers to resolve only an unresolved condition', async () => {
    renderConditions();

    fireEvent.click(await screen.findByTestId('listitem-adip-0'));
    expect(screen.getByTestId('mark-condition-resolved-button')).toBeTruthy();

    fireEvent.click(screen.getByTestId('listitem-adip-1'));
    const resolvedItem = screen.getByTestId('listitem-adip-1').closest('li');
    expect(
      await within(resolvedItem).findByTestId('infopaneitemdetails-resolutionDate'),
    ).toBeTruthy();
    expect(within(resolvedItem).queryByTestId('mark-condition-resolved-button')).toBeNull();
  });

  it('saves an edit to a resolved condition without touching its resolution', async () => {
    renderConditions();
    fireEvent.click(await screen.findByTestId('listitem-adip-1'));
    fireEvent.click(screen.getByTestId('infopaneitemdetails-edit'));

    fireEvent.click(screen.getByTestId('formsubmitcancelrow-2r80-confirmButton'));

    await waitFor(() => expect(put).toHaveBeenCalledTimes(1));
    const [endpoint, payload] = put.mock.calls[0];
    expect(JSON.stringify(endpoint)).toContain('condition-2');
    expect(payload).not.toHaveProperty('resolved');
    expect(payload).not.toHaveProperty('resolutionDate');
    expect(payload).not.toHaveProperty('resolutionPractitionerId');
    expect(payload).not.toHaveProperty('resolutionNote');
  });

  it('shows an edited row collapsed once the edit is saved', async () => {
    renderConditions();
    fireEvent.click(await screen.findByTestId('listitem-adip-1'));
    fireEvent.click(screen.getByTestId('infopaneitemdetails-edit'));

    fireEvent.click(screen.getByTestId('formsubmitcancelrow-2r80-confirmButton'));

    await waitFor(() => expect(screen.queryByTestId('collapse-0a33')).toBeNull());
    expect(screen.getByTestId('listitem-adip-1').getAttribute('aria-expanded')).toBe('false');
  });

  it('un-resolves a resolved condition when Resolved is unticked in its edit form', async () => {
    put.mockClear();
    renderConditions();
    fireEvent.click(await screen.findByTestId('listitem-adip-1'));
    fireEvent.click(screen.getByTestId('infopaneitemdetails-edit'));

    const resolvedCheckbox = screen.getByRole('checkbox');
    expect(resolvedCheckbox.checked).toBe(true);
    fireEvent.click(resolvedCheckbox);
    fireEvent.click(screen.getByTestId('formsubmitcancelrow-2r80-confirmButton'));

    await waitFor(() => expect(put).toHaveBeenCalledTimes(1));
    const [, payload] = put.mock.calls[0];
    expect(payload).toMatchObject({
      resolved: false,
      resolutionDate: null,
      resolutionPractitionerId: null,
      resolutionNote: null,
    });
  });

  it('offers no Resolved checkbox when editing an unresolved condition', async () => {
    renderConditions();
    fireEvent.click(await screen.findByTestId('listitem-adip-0'));
    fireEvent.click(screen.getByTestId('infopaneitemdetails-edit'));

    expect(await screen.findByTestId('formsubmitcancelrow-2r80-confirmButton')).toBeTruthy();
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it('keeps a row open while its resolve form is open', async () => {
    renderConditions();
    const unresolvedRow = await screen.findByTestId('listitem-adip-0');
    fireEvent.click(unresolvedRow);
    fireEvent.click(screen.getByTestId('mark-condition-resolved-button'));

    fireEvent.click(unresolvedRow);
    fireEvent.click(screen.getByTestId('listitem-adip-1'));

    expect(unresolvedRow.getAttribute('aria-expanded')).toBe('true');

    fireEvent.click(screen.getByTestId('formsubmitcancelrow-resolvecondition-cancelButton'));
    await waitFor(() =>
      expect(screen.queryByTestId('formsubmitcancelrow-resolvecondition')).toBeNull(),
    );
  });

  it('shows a row collapsed after an edit started from its open resolve form', async () => {
    renderConditions();
    fireEvent.click(await screen.findByTestId('listitem-adip-0'));
    fireEvent.click(screen.getByTestId('mark-condition-resolved-button'));
    fireEvent.click(screen.getByTestId('infopaneitemdetails-edit'));

    fireEvent.click(await screen.findByTestId('formsubmitcancelrow-2r80-cancelButton'));

    await waitFor(() => expect(screen.queryByTestId('collapse-0a33')).toBeNull());
    expect(screen.getByTestId('listitem-adip-0').getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId('formsubmitcancelrow-resolvecondition')).toBeNull();
  });

  it('shows details read-only for a deceased patient', async () => {
    renderConditions({ readonly: true });

    fireEvent.click(await screen.findByTestId('listitem-adip-0'));

    expect(screen.getByTestId('infopaneitemdetails-recordedDate')).toBeTruthy();
    expect(screen.queryByTestId('infopaneitemdetails-edit')).toBeNull();
    expect(screen.queryByTestId('mark-condition-resolved-button')).toBeNull();
    expect(screen.queryByTestId('addbutton-b0ln')).toBeNull();
  });

  it('deletes a condition only once the delete is confirmed', async () => {
    renderConditions();
    fireEvent.click(await screen.findByTestId('listitem-adip-0'));
    fireEvent.click(screen.getByTestId('infopaneitemdetails-edit'));

    fireEvent.click(screen.getByTestId('formsubmitcancelrow-2r80-deleteButton'));
    expect(await screen.findByTestId('subtext-delete-condition')).toBeTruthy();
    fireEvent.click(screen.getByTestId('outlinedbutton-p957'));
    await waitFor(() => expect(screen.queryByTestId('subtext-delete-condition')).toBeNull());
    expect(del).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('formsubmitcancelrow-2r80-deleteButton'));
    fireEvent.click(await screen.findByTestId('confirmbutton-y3tb'));

    await waitFor(() => expect(del).toHaveBeenCalledTimes(1));
    expect(del.mock.calls[0][0]).toMatchObject({
      template: 'ongoingCondition/:conditionToDeleteId',
      params: { conditionToDeleteId: 'condition-1' },
    });
    await waitFor(() => expect(screen.queryByTestId('collapse-0a33')).toBeNull());
  });
});
