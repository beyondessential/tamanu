import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { IMAGING_REQUEST_STATUS_TYPES } from '@tamanu/constants';

import { renderElementWithTranslatedText } from '../../helpers';

const PAGE_LOAD_TIME = '2026-07-12 10:00:00';

const { form, clock, getCurrentDateTime, imagingRequest } = vi.hoisted(() => {
  const clock = {};
  return {
    form: {},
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
    form.initialValues = initialValues;
    form.render = render;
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

const changeStatus = (status, setFieldValue) => {
  const rendered = form.render({ values: form.initialValues, setFieldValue });
  const [requestSection] = React.Children.toArray(rendered.props.children);
  requestSection.props.onStatusChange({ target: { value: status } });
};

describe('ImagingRequestView', () => {
  beforeEach(() => {
    clock.now = PAGE_LOAD_TIME;
  });

  // The form reinitialises when its initial values change, which discards an unsaved result.
  it('keeps the same initial values when it re-renders later', () => {
    const { rerender } = renderElementWithTranslatedText(<ImagingRequestView />);
    const initialValuesAtPageLoad = form.initialValues;
    expect(initialValuesAtPageLoad.newResult.completedAt).toBe(PAGE_LOAD_TIME);

    clock.now = '2026-07-12 10:00:30';
    rerender(<ImagingRequestView />);

    expect(form.initialValues).toEqual(initialValuesAtPageLoad);
  });

  it('sets the completed time when the status changes to Completed', () => {
    renderElementWithTranslatedText(<ImagingRequestView />);
    const setFieldValue = vi.fn();
    clock.now = '2026-07-12 15:00:00';

    changeStatus(IMAGING_REQUEST_STATUS_TYPES.IN_PROGRESS, setFieldValue);
    expect(setFieldValue).not.toHaveBeenCalled();

    changeStatus(IMAGING_REQUEST_STATUS_TYPES.COMPLETED, setFieldValue);
    expect(setFieldValue).toHaveBeenCalledWith('newResult.completedAt', clock.now);
  });
});
