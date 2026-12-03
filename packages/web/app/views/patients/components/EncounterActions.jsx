import React, { useState } from 'react';
import styled from 'styled-components';

import { ENCOUNTER_TYPES } from '@tamanu/constants';
import {
  Button,
  ButtonWithPermissionCheck,
  TableCellTag,
  TranslatedText,
} from '@tamanu/ui-components';
import { useEncounterDischargeDraftQuery } from '../../../api/queries/useEncounterDischargeDraftQuery';
import { useEncounterDischargeQuery } from '../../../api/queries/useEncounterDischargeQuery';
import { NoteModalActionBlocker } from '../../../components';
import { DischargeModal } from '../../../components/DischargeModal';
import { EncounterRecordModal } from '../../../components/PatientPrinting/modals/EncounterRecordModal';
import { ThreeDotMenu } from '../../../components/ThreeDotMenu';
import { PATIENT_STATUS } from '../../../constants';
import { useAuth } from '../../../contexts/Auth';
import { IS_DISCHARGE_DRAFT_ENABLED } from '../../../forms/dischargeDraft';
import { getPatientStatus } from '../../../utils/getPatientStatus';
import { usePatientNavigation } from '../../../utils/usePatientNavigation';
import { CancelPreAdmissionModal } from './CancelPreAdmissionModal';
import { EditEncounterModal } from './EditEncounterModal';
import { MoveModal } from './MoveModal';

const ENCOUNTER_MODALS = /** @type {const} */ ({
  NONE: 'none',
  CANCEL_PRE_ADMISSION: 'cancelPreAdmission',
  DISCHARGE: 'discharge',
  EDIT: 'edit',
  ENCOUNTER_PROGRESS_RECORD: 'encounterProgressRecord',
  MOVE: 'move',
});

const StyledButton = styled(Button)`
  white-space: nowrap;
  max-height: 40px;
`;

const StyledButtonWithPermissionCheck = styled(ButtonWithPermissionCheck)`
  white-space: nowrap;
  max-height: 40px;
`;

const MoveButtonWithPermissionCheck = styled(StyledButtonWithPermissionCheck)`
  margin-right: -7px;
`;

const ActionsContainer = styled.div`
  display: flex;
  gap: 10px;
`;

const DraftTag = styled(TableCellTag)`
  align-self: center;
`;

const ENCOUNTER_TYPE_PROGRESSION = {
  [ENCOUNTER_TYPES.TRIAGE]: 0,
  [ENCOUNTER_TYPES.OBSERVATION]: 1,
  [ENCOUNTER_TYPES.EMERGENCY]: 2,
  [ENCOUNTER_TYPES.ADMISSION]: 3,
};

const isProgressionForward = (currentState, nextState) =>
  ENCOUNTER_TYPE_PROGRESSION[nextState] > ENCOUNTER_TYPE_PROGRESSION[currentState];

export const EncounterActions = React.memo(({ encounter }) => {
  const { navigateToSummary } = usePatientNavigation();
  const { ability } = useAuth();
  const [openModal, setOpenModal] = useState(ENCOUNTER_MODALS.NONE);
  const [newEncounterType, setNewEncounterType] = useState();
  const onClose = () => setOpenModal(ENCOUNTER_MODALS.NONE);
  const onViewSummary = () => navigateToSummary();

  const { data: discharge } = useEncounterDischargeQuery(encounter);

  // Scoped to the logged-in clinician by the endpoint, so this only lights up for someone
  // returning to their own interrupted discharge.
  const { data: dischargeDraftData } = useEncounterDischargeDraftQuery(encounter.id, {
    enabled: IS_DISCHARGE_DRAFT_ENABLED && !encounter.endDate,
  });
  const hasDischargeDraft = Boolean(dischargeDraftData?.draft);

  const canWriteEncounter = ability.can('write', 'Encounter');
  const isPreAdmission = encounter.encounterType === ENCOUNTER_TYPES.PRE_ADMISSION;

  if (isPreAdmission && encounter.endDate) {
    // A cancelled pre-admission has no discharge, so only its record is offered.
    return (
      <>
        <ActionsContainer>
          <StyledButton
            size="small"
            variant="outlined"
            onClick={() => setOpenModal(ENCOUNTER_MODALS.ENCOUNTER_PROGRESS_RECORD)}
          >
            <TranslatedText
              stringId="patient.encounter.action.encounterRecord"
              fallback="Encounter record"
            />
          </StyledButton>
        </ActionsContainer>
        <EncounterRecordModal
          encounter={encounter}
          open={openModal === ENCOUNTER_MODALS.ENCOUNTER_PROGRESS_RECORD}
          onClose={onClose}
        />
      </>
    );
  }

  if (isPreAdmission) {
    const preAdmissionActions = [
      {
        label: (
          <TranslatedText
            stringId="encounter.action.editEncounterDetails"
            fallback="Edit encounter details"
          />
        ),
        onClick: () => setOpenModal(ENCOUNTER_MODALS.EDIT),
      },
      {
        label: (
          <TranslatedText
            stringId="encounter.action.cancelPreAdmission"
            fallback="Cancel pre-admission"
          />
        ),
        onClick: () => setOpenModal(ENCOUNTER_MODALS.CANCEL_PRE_ADMISSION),
      },
    ];
    return (
      <NoteModalActionBlocker>
        <ActionsContainer>
          <StyledButtonWithPermissionCheck
            size="small"
            color="primary"
            verb="write"
            noun="Encounter"
            onClick={() => {
              setNewEncounterType(ENCOUNTER_TYPES.ADMISSION);
              setOpenModal(ENCOUNTER_MODALS.MOVE);
            }}
          >
            <TranslatedText
              stringId="encounter.action.admitToHospital"
              fallback="Admit to hospital"
            />
          </StyledButtonWithPermissionCheck>
          {canWriteEncounter && <ThreeDotMenu items={preAdmissionActions} />}
        </ActionsContainer>
        <MoveModal
          encounter={encounter}
          newEncounterType={ENCOUNTER_TYPES.ADMISSION}
          open={openModal === ENCOUNTER_MODALS.MOVE}
          onClose={onClose}
        />
        <EditEncounterModal
          encounter={encounter}
          open={openModal === ENCOUNTER_MODALS.EDIT}
          onClose={onClose}
        />
        <CancelPreAdmissionModal
          encounter={encounter}
          open={openModal === ENCOUNTER_MODALS.CANCEL_PRE_ADMISSION}
          onClose={onClose}
        />
      </NoteModalActionBlocker>
    );
  }

  if (encounter.endDate) {
    // Ideally we would have a dedicated encounter type for discharged encounters and filter
    // at the same level as the other encounter types. Because discharge uses clinic data we
    // need this extra check here to only show encounter/discharge summary actions when
    // the encounter is actually discharged (discharge record exists).
    return (
      discharge && (
        <>
          <ActionsContainer data-testid="actionscontainer-w92z">
            <StyledButton
              size="small"
              variant="outlined"
              onClick={() => setOpenModal(ENCOUNTER_MODALS.ENCOUNTER_PROGRESS_RECORD)}
              data-testid="styledbutton-00iz"
            >
              <TranslatedText
                stringId="patient.encounter.action.encounterRecord"
                fallback="Encounter record"
              />
            </StyledButton>
            <br />
            <StyledButton
              size="small"
              color="primary"
              onClick={onViewSummary}
              data-testid="styledbutton-0m1p"
            >
              <TranslatedText
                stringId="patient.encounter.action.dischargeSummary"
                fallback="Discharge summary"
              />
            </StyledButton>
          </ActionsContainer>
          <EncounterRecordModal
            encounter={encounter}
            open={openModal === ENCOUNTER_MODALS.ENCOUNTER_PROGRESS_RECORD}
            onClose={onClose}
            data-testid="encounterrecordmodal-discharged"
          />
        </>
      )
    );
  }

  const onChangeEncounterType = type => {
    setNewEncounterType(type);
    setOpenModal(ENCOUNTER_MODALS.MOVE);
  };

  const actions = [
    {
      label: (
        <TranslatedText
          stringId="encounter.action.editEncounterDetails"
          fallback="Edit encounter details"
        />
      ),
      onClick: () => setOpenModal(ENCOUNTER_MODALS.EDIT),
      condition: () => canWriteEncounter,
    },
    {
      label: (
        <TranslatedText
          stringId="encounter.action.transferToActiveEDCare"
          fallback="Transfer to Active ED care"
        />
      ),
      onClick: () => onChangeEncounterType(ENCOUNTER_TYPES.OBSERVATION),
      condition: () =>
        canWriteEncounter &&
        isProgressionForward(encounter.encounterType, ENCOUNTER_TYPES.OBSERVATION),
    },
    {
      label: (
        <TranslatedText
          stringId="encounter.action.transferToEmergencyShortStay"
          fallback="Transfer to Emergency short stay"
        />
      ),
      onClick: () => onChangeEncounterType(ENCOUNTER_TYPES.EMERGENCY),
      condition: () =>
        canWriteEncounter &&
        isProgressionForward(encounter.encounterType, ENCOUNTER_TYPES.EMERGENCY),
    },
    {
      label: (
        <TranslatedText stringId="encounter.action.admitToHospital" fallback="Admit to hospital" />
      ),
      onClick: () => onChangeEncounterType(ENCOUNTER_TYPES.ADMISSION),
      condition: () =>
        canWriteEncounter &&
        (isProgressionForward(encounter.encounterType, ENCOUNTER_TYPES.ADMISSION) ||
          getPatientStatus(encounter.encounterType) === PATIENT_STATUS.OUTPATIENT),
    },
    {
      label: (
        <TranslatedText
          stringId="encounter.action.prepareDischargeWithoutBeingSeen"
          fallback="Prepare discharge without being seen"
        />
      ),
      onClick: () => setOpenModal(ENCOUNTER_MODALS.DISCHARGE),
      condition: () => canWriteEncounter && encounter.encounterType === ENCOUNTER_TYPES.TRIAGE,
    },
    {
      label: (
        <TranslatedText
          stringId="encounter.action.encounterProgressRecord"
          fallback="Encounter progress record"
        />
      ),
      onClick: () => setOpenModal(ENCOUNTER_MODALS.ENCOUNTER_PROGRESS_RECORD),
      condition: () => !encounter.endDate,
    },
  ].filter(action => !action.condition || action.condition());

  return (
    <NoteModalActionBlocker>
      <ActionsContainer>
        {encounter.endDate ? (
          <>
            <Button
              size="small"
              variant="outlined"
              onClick={() => setOpenModal(ENCOUNTER_MODALS.ENCOUNTER_PROGRESS_RECORD)}
            >
              <TranslatedText
                stringId="encounter.action.encounterRecord"
                fallback="Encounter record"
              />
            </Button>
            <Button size="small" onClick={() => navigateToSummary()}>
              <TranslatedText
                stringId="encounter.action.dischargeSummary"
                fallback="Discharge summary"
              />
            </Button>
          </>
        ) : (
          <>
            {hasDischargeDraft && (
              <DraftTag data-testid="dischargedrafttag-p3wq">
                <TranslatedText stringId="discharge.draft.tag" fallback="Draft" />
              </DraftTag>
            )}
            <StyledButtonWithPermissionCheck
              size="small"
              variant="outlined"
              verb="write"
              noun="Encounter"
              onClick={() => setOpenModal(ENCOUNTER_MODALS.DISCHARGE)}
            >
              <TranslatedText
                stringId="encounter.action.prepareDischarge"
                fallback="Prepare discharge"
              />
            </StyledButtonWithPermissionCheck>
            <MoveButtonWithPermissionCheck
              size="small"
              color="primary"
              verb="write"
              noun="Encounter"
              onClick={() => {
                setNewEncounterType(null);
                setOpenModal(ENCOUNTER_MODALS.MOVE);
              }}
            >
              <TranslatedText stringId="encounter.action.movePatient" fallback="Move patient" />
            </MoveButtonWithPermissionCheck>
          </>
        )}
        <ThreeDotMenu items={actions} data-testid="threedotmenu-5t9u" />
      </ActionsContainer>

      {/* Hidden modals */}
      <MoveModal
        encounter={encounter}
        newEncounterType={newEncounterType}
        open={openModal === ENCOUNTER_MODALS.MOVE}
        onClose={onClose}
        data-testid="MoveModal-00xl"
      />

      <EditEncounterModal
        encounter={encounter}
        open={openModal === ENCOUNTER_MODALS.EDIT}
        onClose={onClose}
      />

      <DischargeModal
        encounter={encounter}
        open={openModal === ENCOUNTER_MODALS.DISCHARGE}
        onClose={onClose}
        data-testid="dischargemodal-9lol"
      />
      <EncounterRecordModal
        encounter={encounter}
        open={openModal === ENCOUNTER_MODALS.ENCOUNTER_PROGRESS_RECORD}
        onClose={onClose}
        data-testid="encounterrecordmodal-00xl"
      />
    </NoteModalActionBlocker>
  );
});
