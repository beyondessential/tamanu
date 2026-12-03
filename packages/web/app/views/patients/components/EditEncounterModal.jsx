import React from 'react';
import styled from 'styled-components';
import * as yup from 'yup';

import { FORM_TYPES } from '@tamanu/constants/forms';
import {
  DateField,
  DateTimeField,
  Form,
  FormGrid,
  TextField,
  useApi,
  useSettings,
  useSuggester,
  useDateTime,
} from '@tamanu/ui-components';
import {
  DynamicSelectField,
  Field,
  FormModal,
  LocalisedField,
  ModalFormActionRow,
  RadioField,
  SuggesterSelectField,
  useLocalisedSchema,
} from '../../../components';
import { TranslatedText } from '../../../components/Translation/TranslatedText';
import { useQueryClient } from '@tanstack/react-query';
import { useUpdateEncounterMutation } from '../../../api/mutations/useEncounterMutation';
import { ENCOUNTER_QUERY_KEY } from '../../../api/queries/useEncounterQuery';
import { useTranslation } from '../../../contexts/Translation';
import { emptyToNull } from '../../../utils/validation';
import { ENCOUNTER_TYPES } from '@tamanu/constants';
import { isEmergencyPatient } from '../../../utils/isEmergencyPatient';
import { route } from '@tamanu/api-client';
import { EncounterForm } from '../../../forms/EncounterForm';

const StyledFormGrid = styled(FormGrid)`
  margin-bottom: 20px;
`;

const PatientTypeField = props => (
  <LocalisedField
    name="patientBillingTypeId"
    label={
      <TranslatedText
        stringId="general.localisedField.patientBillingTypeId.label"
        fallback="Patient type"
        data-testid="translatedtext-67v8"
      />
    }
    endpoint="patientBillingType"
    component={SuggesterSelectField}
    data-testid="localisedfield-amji"
    {...props}
  />
);

const FirstColumnPatientTypeField = styled(PatientTypeField)`
  grid-column-start: 1;
`;

const HospitalAdmissionFields = () => {
  const referralSourceSuggester = useSuggester('referralSource');

  return (
    <>
      <Field
        name="startDate"
        component={DateTimeField}
        label={
          <TranslatedText
            stringId="encounter.admissionDateTime.label"
            fallback="Admission date & time"
          />
        }
        required
        saveDateAsString
        data-testid="field-admission-time"
      />
      <Field
        name="estimatedEndDate"
        component={DateField}
        label={
          <TranslatedText
            stringId="patient.encounter.movePatient.estimatedDischargeDate.label"
            fallback="Estimated discharge date"
          />
        }
        data-testid="field-discharge-date"
      />
      <PatientTypeField />
      <Field
        name="referralSourceId"
        component={DynamicSelectField}
        suggester={referralSourceSuggester}
        label={
          <TranslatedText stringId="encounter.referralSource.label" fallback="Referral source" />
        }
        data-testid="field-referral-source"
      />
      <div style={{ gridColumn: '1 / -1' }}>
        <LocalisedField
          name="dietIds"
          component={SuggesterSelectField}
          endpoint="diet"
          isMulti
          label={<TranslatedText stringId="encounter.diet.label" fallback="Diet" />}
          data-testid="field-diet"
        />
      </div>
      <div style={{ gridColumn: '1 / -1' }}>
        <LocalisedField
          name="reasonForEncounter"
          component={TextField}
          label={
            <TranslatedText
              stringId="encounter.reasonForEncounter.label"
              fallback="Reason for encounter"
            />
          }
          data-testid="field-reasonForEncounter"
        />
      </div>
    </>
  );
};

const ClinicFields = () => {
  const referralSourceSuggester = useSuggester('referralSource');

  return (
    <>
      <Field
        name="startDate"
        component={DateTimeField}
        label={
          <TranslatedText
            stringId="encounter.checkInDateTime.label"
            fallback="Check-in date & time"
          />
        }
        required
        saveDateAsString
        data-testid="field-check-in-time"
      />
      <FirstColumnPatientTypeField />
      <Field
        name="referralSourceId"
        component={DynamicSelectField}
        suggester={referralSourceSuggester}
        label={
          <TranslatedText stringId="encounter.referralSource.label" fallback="Referral source" />
        }
        data-testid="field-referral-source"
      />
      <div style={{ gridColumn: '1 / -1' }}>
        <LocalisedField
          name="reasonForEncounter"
          component={TextField}
          label={
            <TranslatedText
              stringId="encounter.reasonForEncounter.label"
              fallback="Reason for encounter"
            />
          }
          data-testid="field-reason-for-encounter"
        />
      </div>
    </>
  );
};

const TriageFields = () => {
  const { getSetting } = useSettings();
  const { getCurrentDateTime } = useDateTime();
  const triageCategories = getSetting('triageCategories');
  const triageReasonSuggester = useSuggester('triageReason');
  const secondaryTriageReasonSuggester = useSuggester('triageReason');

  return (
    <>
      <Field
        name="arrivalTime"
        component={DateTimeField}
        label={
          <TranslatedText stringId="triage.arrivalDateTime.label" fallback="Arrival date & time" />
        }
        max={getCurrentDateTime()}
        saveDateAsString
        data-testid="field-admission-time"
      />
      <Field
        name="startDate"
        component={DateTimeField}
        label={
          <TranslatedText stringId="triage.triageDateTime.label" fallback="Triage date & time" />
        }
        required
        max={getCurrentDateTime()}
        saveDateAsString
        data-testid="field-admission-time"
      />
      <LocalisedField
        name="arrivalModeId"
        label={
          <TranslatedText
            stringId="general.localisedField.arrivalModeId.label"
            fallback="Arrival mode"
            data-testid="translatedtext-7qdb"
          />
        }
        component={SuggesterSelectField}
        endpoint="arrivalMode"
        data-testid="localisedfield-hjex"
      />
      <PatientTypeField />
      <Field
        name="score"
        label={
          <TranslatedText
            stringId="triage.triageScore.label"
            fallback="Triage score"
            data-testid="translatedtext-0xff"
          />
        }
        component={RadioField}
        fullWidth
        options={triageCategories?.map(x => ({ value: x.level.toString(), ...x })) || []}
        style={{ gridColumn: '1/-1' }}
        data-testid="field-4vw2"
      />
      <div style={{ gridColumn: '1 / -1' }}>
        <Field
          name="chiefComplaintId"
          label={
            <TranslatedText
              stringId="triage.chiefComplaint.label"
              fallback="Chief complaint"
              data-testid="translatedtext-tdrb"
            />
          }
          component={DynamicSelectField}
          suggester={triageReasonSuggester}
          required
          data-testid="field-a7cu"
        />
      </div>
      <div style={{ gridColumn: '1 / -1' }}>
        <Field
          name="secondaryComplaintId"
          label={
            <TranslatedText
              stringId="triage.secondaryComplaint.label"
              fallback="Secondary complaint"
              data-testid="translatedtext-1xyf"
            />
          }
          component={DynamicSelectField}
          suggester={secondaryTriageReasonSuggester}
          data-testid="field-1ktz"
        />
      </div>
    </>
  );
};

const FormFields = ({ encounterType }) => {
  switch (encounterType) {
    case ENCOUNTER_TYPES.ADMISSION:
      return <HospitalAdmissionFields />;
    case ENCOUNTER_TYPES.CLINIC:
    case ENCOUNTER_TYPES.IMAGING:
      return <ClinicFields />;
    case ENCOUNTER_TYPES.TRIAGE:
    case ENCOUNTER_TYPES.EMERGENCY:
    case ENCOUNTER_TYPES.OBSERVATION:
      return <TriageFields />;
    default:
      return 'No edit template for this encounter type found';
  }
};

const getFormInitialValues = ({ encounter, triage = {} }) => {
  const {
    diets,
    referralSourceId,
    patientBillingTypeId,
    reasonForEncounter,
    startDate,
    estimatedEndDate,
  } = encounter;

  const { chiefComplaintId, secondaryComplaintId, arrivalTime, arrivalModeId, score } = triage;

  const baseInitialValues = { startDate };
  switch (encounter.encounterType) {
    case ENCOUNTER_TYPES.ADMISSION:
      return {
        ...baseInitialValues,
        dietIds: JSON.stringify(diets?.map(diet => diet.id)),
        referralSourceId,
        patientBillingTypeId,
        reasonForEncounter,
        estimatedEndDate,
      };
    case ENCOUNTER_TYPES.CLINIC:
    case ENCOUNTER_TYPES.IMAGING:
      return {
        ...baseInitialValues,
        referralSourceId,
        patientBillingTypeId,
        reasonForEncounter,
      };
    case ENCOUNTER_TYPES.TRIAGE:
    case ENCOUNTER_TYPES.EMERGENCY:
    case ENCOUNTER_TYPES.OBSERVATION:
      return {
        ...baseInitialValues,
        chiefComplaintId,
        secondaryComplaintId,
        arrivalTime,
        arrivalModeId,
        patientBillingTypeId,
        score,
      };
    default:
      return {};
  }
};

export const EditEncounterModal = React.memo(({ open, onClose, encounter }) => {
  const api = useApi();
  const queryClient = useQueryClient();
  const { mutateAsync: updateEncounter } = useUpdateEncounterMutation(encounter.id);
  const { getCurrentDateTime } = useDateTime();
  const { getTranslation } = useTranslation();
  const { getLocalisedSchema } = useLocalisedSchema();

  const isEmergency = isEmergencyPatient(encounter.encounterType);

  const encounterValidationSchema = yup.object().shape({
    patientBillingTypeId: getLocalisedSchema({ name: 'patientBillingTypeId' }).nullable(),
  });

  // Arrival time is optional and is null when none was recorded, and either field can be '' mid-edit
  // when the user clears it, so both are nullable with an empty-string transform. The triage date
  // (startDate) stays required; neither may be in the future.
  const triageValidationSchema = encounterValidationSchema.shape({
    arrivalTime: yup
      .date()
      .nullable()
      .transform(emptyToNull)
      .max(
        getCurrentDateTime(),
        getTranslation(
          'validation.rule.arrivalTimeNotInFuture',
          'Arrival time cannot be in the future',
        ),
      ),
    startDate: yup
      .date()
      .nullable()
      .transform(emptyToNull)
      .required()
      .max(
        getCurrentDateTime(),
        getTranslation(
          'validation.rule.triageTimeNotInFuture',
          'Triage time cannot be in the future',
        ),
      ),
  });

  const triage = encounter.triages?.[0];

  const onSubmitTriageForm = async ({
    startDate,
    arrivalTime,
    arrivalModeId,
    patientBillingTypeId,
    score,
    chiefComplaintId,
    secondaryComplaintId,
  }) => {
    const submittedTime = getCurrentDateTime();
    // These are separate writes with no shared transaction, so refresh the encounter whatever
    // happens: if a later write fails, the view still shows what was saved before it.
    try {
      // Patient type lives on the encounter rather than the triage, and is saved apart from the
      // start date below so the change still gets its system note. It goes first because it is the
      // write most likely to be refused, and a refusal then leaves nothing half-saved.
      if ((patientBillingTypeId ?? null) !== (encounter.patientBillingTypeId ?? null)) {
        // A cleared select gives undefined, which would drop out of the request body and leave the
        // old patient type in place, so send null to clear it.
        await updateEncounter({ submittedTime, patientBillingTypeId: patientBillingTypeId ?? null });
      }

      await api.put(route('triage/:triageId', { triageId: triage?.id }), {
        submittedTime,
        encounterId: encounter.id,
        arrivalTime,
        triageTime: startDate,
        arrivalModeId,
        score,
        chiefComplaintId,
        secondaryComplaintId,
      });

      // Keep the encounter start date in sync with the triage start date when using this form
      await updateEncounter({ startDate, skipSystemNotes: true });
    } finally {
      await queryClient.invalidateQueries([ENCOUNTER_QUERY_KEY, encounter.id], { exact: true });
    }
    onClose();
  };

  const onSubmitEncounterForm = async ({
    startDate,
    referralSourceId,
    patientBillingTypeId,
    dietIds,
    reasonForEncounter,
    estimatedEndDate,
  }) => {
    await updateEncounter({
      submittedTime: getCurrentDateTime(),
      startDate,
      // A cleared select gives undefined, which would drop out of the request body
      referralSourceId: referralSourceId ?? null,
      patientBillingTypeId: patientBillingTypeId ?? null,
      dietIds,
      reasonForEncounter,
      estimatedEndDate,
    });
    onClose();
  };

  if (encounter.encounterType === ENCOUNTER_TYPES.PRE_ADMISSION) {
    // The pre-admission has the same fields as creating one, so the create form is reused
    const onSubmitPreAdmissionForm = async ({
      plannedAdmissionDate,
      departmentId,
      examinerId,
      patientBillingTypeId,
      referralSourceId,
      dietIds,
      reasonForEncounter,
    }) => {
      await updateEncounter({
        submittedTime: getCurrentDateTime(),
        plannedAdmissionDate,
        departmentId,
        examinerId,
        // A cleared select gives undefined, which would drop out of the request body
        patientBillingTypeId: patientBillingTypeId ?? null,
        referralSourceId: referralSourceId ?? null,
        dietIds,
        reasonForEncounter,
      });
      onClose();
    };

    return (
      <FormModal
        title="Edit encounter details"
        open={open}
        onClose={onClose}
        data-testid="formmodal-pre-admission-edit"
        width="md"
      >
        <EncounterForm
          encounterType={ENCOUNTER_TYPES.PRE_ADMISSION}
          editedObject={{
            plannedAdmissionDate: encounter.plannedAdmissionDate,
            departmentId: encounter.departmentId,
            examinerId: encounter.examinerId,
            patientBillingTypeId: encounter.patientBillingTypeId,
            referralSourceId: encounter.referralSourceId,
            dietIds: JSON.stringify(encounter.diets?.map(diet => diet.id) ?? []),
            reasonForEncounter: encounter.reasonForEncounter,
          }}
          onSubmit={onSubmitPreAdmissionForm}
          onCancel={onClose}
        />
      </FormModal>
    );
  }

  return (
    <FormModal
      title="Edit encounter details"
      open={open}
      onClose={onClose}
      data-testid="formmodal-httn"
      width="md"
    >
      <Form
        initialValues={getFormInitialValues({ encounter, triage })}
        formType={FORM_TYPES.EDIT_FORM}
        validationSchema={isEmergency ? triageValidationSchema : encounterValidationSchema}
        onSubmit={isEmergency ? onSubmitTriageForm : onSubmitEncounterForm}
        render={({ submitForm }) => (
          <>
            <StyledFormGrid>
              <FormFields encounterType={encounter.encounterType} />
            </StyledFormGrid>
            <ModalFormActionRow
              onConfirm={submitForm}
              confirmText={
                <TranslatedText
                  stringId="general.action.saveChanges"
                  fallback="Save changes"
                  data-testid="translatedtext-lvb6"
                />
              }
              onCancel={onClose}
              data-testid="modalformactionrow-35ou"
            />
          </>
        )}
        data-testid="form-0lgu"
      />
    </FormModal>
  );
});
