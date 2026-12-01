import React from 'react';
import { useQueryClient } from '@tanstack/react-query';
import styled from 'styled-components';

import { route } from '@tamanu/api-client';
import { FORM_TYPES } from '@tamanu/constants/forms';
import { Form, FormGrid, TextField, useApi } from '@tamanu/ui-components';
import { Field, FormModal, ModalFormActionRow } from '../../../components';
import { TranslatedText } from '../../../components/Translation/TranslatedText';
import { ENCOUNTER_QUERY_KEY } from '../../../api/queries/useEncounterQuery';
import { usePatient } from '../../../contexts/Patient';
import { invalidatePatientDataQueries } from '../../../utils/invalidatePatientDataQueries';
import { usePatientNavigation } from '../../../utils/usePatientNavigation';

const Warning = styled.p`
  margin: 0 0 20px;
`;

export const CancelPreAdmissionModal = React.memo(({ open, onClose, encounter }) => {
  const api = useApi();
  const queryClient = useQueryClient();
  const { patient } = usePatient();
  const { navigateToPatient } = usePatientNavigation();

  const onSubmit = async ({ reasonForCancellation }) => {
    const reason = reasonForCancellation?.trim();
    // The route refuses an empty reason, so a blank one is left out
    await api.post(
      route('encounter/:encounterId/cancelPreAdmission', { encounterId: encounter.id }),
      reason ? { reasonForCancellation: reason } : {},
    );
    // Refresh what depends on the patient having an active encounter, as discharging does
    invalidatePatientDataQueries(queryClient, patient?.id);
    queryClient.invalidateQueries([ENCOUNTER_QUERY_KEY, encounter.id]);
    navigateToPatient(patient?.id);
    onClose();
  };

  return (
    <FormModal
      title={
        <TranslatedText
          stringId="encounter.cancelPreAdmission.title"
          fallback="Cancel pre-admission"
        />
      }
      open={open}
      onClose={onClose}
      width="sm"
    >
      <Form
        initialValues={{}}
        formType={FORM_TYPES.CREATE_FORM}
        onSubmit={onSubmit}
        render={({ submitForm }) => (
          <>
            <Warning>
              <TranslatedText
                stringId="encounter.cancelPreAdmission.warning"
                fallback="Are you sure you would like to cancel this pre-admission? This is irreversible."
              />
            </Warning>
            <FormGrid columns={1}>
              <Field
                name="reasonForCancellation"
                component={TextField}
                inputProps={{ maxLength: 255 }}
                label={
                  <TranslatedText
                    stringId="encounter.cancelPreAdmission.reason.label"
                    fallback="Reason for cancellation"
                  />
                }
              />
            </FormGrid>
            <ModalFormActionRow
              onConfirm={submitForm}
              confirmText={
                <TranslatedText
                  stringId="encounter.cancelPreAdmission.confirm"
                  fallback="Cancel pre-admission"
                />
              }
              onCancel={onClose}
              cancelText={<TranslatedText stringId="general.action.goBack" fallback="Go back" />}
            />
          </>
        )}
      />
    </FormModal>
  );
});
