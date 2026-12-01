import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider } from 'styled-components';
import { createTheme } from '@material-ui/core/styles';
import { describe, expect, it, vi } from 'vitest';

const { api, navigateToPatient } = vi.hoisted(() => ({
  api: { post: vi.fn(async () => ({})) },
  navigateToPatient: vi.fn(),
}));

vi.mock('@tamanu/ui-components', async () => ({
  ...(await vi.importActual('@tamanu/ui-components')),
  useApi: () => api,
}));
vi.mock('../../../app/contexts/Patient', () => ({
  usePatient: () => ({ patient: { id: 'patient-1' } }),
}));
vi.mock('../../../app/utils/usePatientNavigation', () => ({
  usePatientNavigation: () => ({ navigateToPatient }),
}));

import { SettingsContext } from '@tamanu/ui-components';
import { TranslationProvider } from '../../../app/contexts/Translation';
import { CancelPreAdmissionModal } from '../../../app/views/patients/components/CancelPreAdmissionModal';

const TRANSLATION_CONTEXT = {
  getTranslation: (_id, fallback) => fallback,
  getEnumTranslation: (_values, value) => value,
  updateStoredLanguage: () => {},
  storedLanguage: 'en',
  translations: {},
};

const renderModal = () => {
  const onClose = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ThemeProvider theme={createTheme({})}>
        <SettingsContext.Provider value={{ getSetting: () => undefined }}>
          <TranslationProvider value={TRANSLATION_CONTEXT}>
            <CancelPreAdmissionModal open onClose={onClose} encounter={{ id: 'encounter-1' }} />
          </TranslationProvider>
        </SettingsContext.Provider>
      </ThemeProvider>
    </QueryClientProvider>,
  );
  return onClose;
};

const CANCEL_ROUTE = expect.objectContaining({
  template: 'encounter/:encounterId/cancelPreAdmission',
  params: { encounterId: 'encounter-1' },
});

const confirm = () => fireEvent.click(screen.getByRole('button', { name: 'Cancel pre-admission' }));

describe('CancelPreAdmissionModal', () => {
  it('posts the reason to the cancel route, then returns to the patient', async () => {
    api.post.mockClear();
    const onClose = renderModal();
    fireEvent.change(screen.getByLabelText(/Reason for cancellation/), {
      target: { value: 'Patient recovered' },
    });
    confirm();
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
    expect(api.post).toHaveBeenCalledWith(CANCEL_ROUTE, {
      reasonForCancellation: 'Patient recovered',
    });
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(navigateToPatient).toHaveBeenCalledWith('patient-1');
  });

  it('omits the reason when it is blank', async () => {
    api.post.mockClear();
    renderModal();
    fireEvent.change(screen.getByLabelText(/Reason for cancellation/), { target: { value: '  ' } });
    confirm();
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
    expect(api.post).toHaveBeenCalledWith(CANCEL_ROUTE, {});
  });

  it('limits the reason to the 255 characters the server accepts', () => {
    renderModal();
    expect(screen.getByLabelText(/Reason for cancellation/).getAttribute('maxlength')).toBe('255');
  });
});
