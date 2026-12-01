import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen } from '@testing-library/react';
import { Formik } from 'formik';

import '../../app/utils/errorMessages';
import { renderElementWithTranslatedText } from '../helpers';
import { EncounterForm } from '../../app/forms/EncounterForm';
import { SelectEncounterTypeModal } from '../../app/components/SelectEncounterTypeModal';

const { captured, settings } = vi.hoisted(() => ({ captured: {}, settings: {} }));

vi.mock('@tamanu/ui-components', async importOriginal => {
  const actual = await importOriginal();
  return {
    ...actual,
    useDateTime: () => ({ getCurrentDateTime: () => '2026-07-12 00:00:00' }),
    Form: ({ validationSchema, initialValues, render, onSubmit }) => {
      captured.onSubmit = onSubmit;
      captured.validationSchema = validationSchema;
      captured.initialValues = initialValues;
      return (
        <Formik initialValues={initialValues} onSubmit={() => {}}>
          {() => render({ submitForm: () => {}, values: initialValues })}
        </Formik>
      );
    },
  };
});

// Fields are stubbed to a marker carrying the name, whether it is required and its component.
vi.mock('../../app/components', async importOriginal => {
  const actual = await importOriginal();
  const Marker = ({ name, required, component }) => (
    <div
      data-testid={`field-${name}`}
      data-required={Boolean(required)}
      data-component={component?.displayName ?? component?.name}
    />
  );
  return {
    ...actual,
    Field: Marker,
    LocalisedField: Marker,
    LocalisedLocationField: () => null,
    LocationAvailabilityWarningMessage: () => <div data-testid="location-warning" />,
    useLocalisedSchema: () => ({ getLocalisedSchema: () => ({ nullable: () => undefined }) }),
  };
});

vi.mock('../../app/contexts/Settings', () => ({
  useSettings: () => ({ getSetting: path => settings[path] }),
}));

vi.mock('../../app/api', () => ({
  useSuggester: () => ({}),
}));

describe('EncounterForm', () => {
  beforeEach(() => {
    for (const key of Object.keys(settings)) delete settings[key];
  });

  describe('pre-admission', () => {
    const renderPreAdmission = () =>
      renderElementWithTranslatedText(
        <EncounterForm encounterType="preAdmission" onSubmit={() => {}} onCancel={() => {}} />,
      );

    it('has a required date-only planned admission date and no location or start date', () => {
      renderPreAdmission();

      const plannedAdmissionDate = screen.getByTestId('field-plannedAdmissionDate');
      expect(plannedAdmissionDate.dataset.required).toBe('true');
      expect(plannedAdmissionDate.dataset.component).toBe('DateField');
      expect(screen.queryByTestId('field-locationId')).toBeNull();
      expect(screen.queryByTestId('location-warning')).toBeNull();
      expect(screen.queryByTestId('field-startDate')).toBeNull();
      expect(screen.getByTestId('field-dietIds')).toBeTruthy();
      expect(captured.initialValues.startDate).toBeUndefined();
    });

    it('requires the planned admission date but not a location or start date', async () => {
      renderPreAdmission();
      const valid = { encounterType: 'preAdmission', examinerId: 'e', departmentId: 'd' };

      await expect(captured.validationSchema.validate(valid)).rejects.toThrow();
      await expect(
        captured.validationSchema.validate({ ...valid, plannedAdmissionDate: '2026-08-01' }),
      ).resolves.toBeTruthy();
    });
  });

  describe('pre-admission with a location in the initial values', () => {
    const locationInitialValues = {
      examinerId: 'clinician-1',
      locationId: 'location-1',
      locationGroup: 'group-1',
      locationGroupId: 'group-1',
      plannedLocationId: 'location-2',
    };

    it('never carries a location into the form values or the submitted body', () => {
      const onSubmit = vi.fn();
      renderElementWithTranslatedText(
        <EncounterForm
          encounterType="preAdmission"
          onSubmit={onSubmit}
          initialValues={locationInitialValues}
        />,
      );

      expect(captured.initialValues.examinerId).toBe('clinician-1');
      for (const key of ['locationId', 'locationGroup', 'locationGroupId', 'plannedLocationId']) {
        expect(captured.initialValues).not.toHaveProperty(key);
      }

      captured.onSubmit({ ...locationInitialValues, departmentId: 'd' });
      const [submitted] = onSubmit.mock.calls[0];
      expect(submitted).toEqual({ examinerId: 'clinician-1', departmentId: 'd' });
    });

    it('still prefills the location for an ordinary type', () => {
      renderElementWithTranslatedText(
        <EncounterForm
          encounterType="clinic"
          onSubmit={() => {}}
          initialValues={locationInitialValues}
        />,
      );

      expect(captured.initialValues.locationId).toBe('location-1');
      expect(captured.initialValues.locationGroup).toBe('group-1');
      expect(captured.initialValues.examinerId).toBe('clinician-1');
    });
  });

  describe('field order', () => {
    const isBefore = (first, second) =>
      Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING);

    it('puts Patient type before Referral source on a pre-admission', () => {
      renderElementWithTranslatedText(
        <EncounterForm encounterType="preAdmission" onSubmit={() => {}} />,
      );

      expect(
        isBefore(
          screen.getByTestId('field-patientBillingTypeId'),
          screen.getByTestId('field-referralSourceId'),
        ),
      ).toBe(true);
    });

    it('leaves Referral source before Patient type on other types', () => {
      renderElementWithTranslatedText(
        <EncounterForm encounterType="clinic" onSubmit={() => {}} />,
      );

      expect(
        isBefore(
          screen.getByTestId('field-referralSourceId'),
          screen.getByTestId('field-patientBillingTypeId'),
        ),
      ).toBe(true);
    });
  });

  describe('other encounter types', () => {
    const renderAdmission = () =>
      renderElementWithTranslatedText(
        <EncounterForm encounterType="admission" onSubmit={() => {}} />,
      );

    it('keeps the required location and has no planned admission date', async () => {
      renderAdmission();

      expect(screen.getByTestId('field-locationId').dataset.required).toBe('true');
      expect(screen.getByTestId('field-startDate')).toBeTruthy();
      expect(screen.queryByTestId('field-plannedAdmissionDate')).toBeNull();

      const valid = {
        encounterType: 'admission',
        examinerId: 'e',
        departmentId: 'd',
        startDate: '2026-07-12 00:00:00',
      };
      await expect(captured.validationSchema.validate(valid)).rejects.toThrow();
      await expect(
        captured.validationSchema.validate({ ...valid, locationId: 'l' }),
      ).resolves.toBeTruthy();
    });
  });
});

describe('SelectEncounterTypeModal', () => {
  const renderModal = () =>
    renderElementWithTranslatedText(
      <SelectEncounterTypeModal open onClose={() => {}} onSelectEncounterType={() => {}} />,
    );

  beforeEach(() => {
    for (const key of Object.keys(settings)) delete settings[key];
  });

  it('omits the Pre-admission option when features.preAdmission is off', () => {
    settings['features.preAdmission'] = false;
    renderModal();

    expect(screen.queryByTestId('encounteroptiontypebutton-haqi-preAdmission')).toBeNull();
    expect(screen.queryByText('Pre-admission')).toBeNull();
    expect(screen.getByText('Hospital admission')).toBeTruthy();
  });

  it('shows the Pre-admission option when features.preAdmission is on', () => {
    settings['features.preAdmission'] = true;
    renderModal();

    expect(screen.getByText('Pre-admission')).toBeTruthy();
    expect(screen.getByText('Hospital admission')).toBeTruthy();
  });
});
