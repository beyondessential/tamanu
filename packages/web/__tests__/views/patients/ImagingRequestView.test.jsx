import React from 'react';
import { describe, it, expect, vi } from 'vitest';

import { renderElementWithTranslatedText } from '../../helpers';

const { captured, clock, getCurrentDateTime, imagingRequest } = vi.hoisted(() => {
  const clock = { now: '2026-07-12 10:00:00' };
  return {
    captured: {},
    clock,
    getCurrentDateTime: () => clock.now,
    imagingRequest: { id: 'imaging-request-1', status: 'pending', results: [] },
  };
});

vi.mock('@tamanu/ui-components', async importOriginal => ({
  ...(await importOriginal()),
  useApi: () => ({}),
  useDateTime: () => ({ getCurrentDateTime }),
  Form: ({ initialValues, render }) => {
    captured.initialValues = initialValues;
    captured.render = render;
    return null;
  },
}));

vi.mock('../../../app/api/queries/useImagingRequestQuery', () => ({
  useImagingRequestQuery: () => ({ data: imagingRequest, isLoading: false }),
}));

vi.mock('../../../app/contexts/Auth', () => ({
  useAuth: () => ({ currentUser: { id: 'user-1' }, facilityId: 'facility-1' }),
}));

vi.mock('../../../app/contexts/Patient', () => ({
  usePatient: () => ({ patient: { id: 'patient-1' }, isLoading: false }),
}));

vi.mock('../../../app/views/patients/imagingRequest/CancelModalButton', () => ({
  CancelModalButton: () => null,
}));

vi.mock('../../../app/views/patients/imagingRequest/PrintModalButton', () => ({
  PrintModalButton: () => null,
}));

vi.mock('react-router', () => ({
  useParams: () => ({ imagingRequestId: 'imaging-request-1' }),
  useNavigate: () => () => {},
}));

import { ImagingRequestView } from '../../../app/views/patients/imagingRequest/ImagingRequestView';

describe('ImagingRequestView', () => {
  it('keeps the form initial values when it re-renders later', () => {
    // The form reinitialises when its initial values change, which discards an unsaved result.
    const { rerender } = renderElementWithTranslatedText(<ImagingRequestView />);
    const initialValuesAtMount = captured.initialValues;
    expect(initialValuesAtMount.newResult.completedAt).toBe('2026-07-12 10:00:00');

    clock.now = '2026-07-12 10:00:30';
    rerender(<ImagingRequestView />);

    expect(captured.initialValues).toEqual(initialValuesAtMount);
  });

  it('sets the completed time when the status changes to completed', () => {
    renderElementWithTranslatedText(<ImagingRequestView />);
    const setFieldValue = vi.fn();
    const form = captured.render({ values: captured.initialValues, setFieldValue });
    const [requestSection] = React.Children.toArray(form.props.children);

    clock.now = '2026-07-12 15:00:00';
    requestSection.props.onStatusChange({ target: { value: 'in_progress' } });
    expect(setFieldValue).not.toHaveBeenCalled();

    requestSection.props.onStatusChange({ target: { value: 'completed' } });
    expect(setFieldValue).toHaveBeenCalledWith('newResult.completedAt', '2026-07-12 15:00:00');
  });
});
