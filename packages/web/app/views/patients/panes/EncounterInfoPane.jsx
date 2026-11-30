import React, { useState } from 'react';
import styled from 'styled-components';
import {
  DateDisplay,
  FormModal,
  ModalFormActionRow,
  TextButton,
  TranslatedEnum,
} from '../../../components';
import { differenceInMinutes, formatDuration, intervalToDuration } from 'date-fns';
import { getFullLocationName } from '../../../utils/location';
import {
  EncounterInfoCard as InfoCard,
  EncounterInfoCardItem as InfoCardItem,
} from '../../../components/EncounterInfoCard';
import { getDepartmentName } from '../../../utils/department';
import { TranslatedText } from '../../../components/Translation/TranslatedText';
import {
  arrivalDateIcon,
  departmentIcon,
  dietIcon,
  dischargeDateIcon,
  encounterTypeIcon,
  locationIcon,
  patientTypeIcon,
  reasonForEncounterIcon,
  referralSourceIcon,
  supervisingClinicianIcon,
  triageScoreIcon,
} from '../../../constants/images';
import { isInpatient } from '../../../utils/isInpatient';
import { isEmergencyPatient } from '../../../utils/isEmergencyPatient';
import { TranslatedReferenceData } from '../../../components/Translation/index.js';
import { ThemedTooltip } from '../../../components/Tooltip.jsx';
import { ENCOUNTER_TYPE_LABELS, ENCOUNTER_TYPES, FORM_TYPES } from '@tamanu/constants';
import {
  DateField,
  Field,
  Form,
  TAMANU_COLORS,
  UnstyledHtmlButton,
  useDateTime,
} from '@tamanu/ui-components';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import { useUpdateEncounterMutation } from '../../../api/mutations/useEncounterMutation';
import { getEncounterStartDateLabel } from '../../../utils/getEncounterStartDateLabel.jsx';
import { PlusIcon } from '../../../assets/icons/PlusIcon';
import { useAuth } from '../../../contexts/Auth';
import { PlannedMoveActions } from '../components/PlannedMoveActions';
import { PrimaryDiagnoses } from '../components/PrimaryDiagnoses';

// The details are two columns, then a row of the less-used details beneath them. A grid keeps
// that row's two details in line with each other, however tall the columns above them grow, such
// as with a long reason for encounter.
const DetailsGrid = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
  column-gap: 50px;
  row-gap: 10px;
  width: 100%;
`;

const InfoCardColumn = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
`;

// Sits in the bottom right corner of the encounter details, on their last line.
const MoreDetailsToggle = styled(UnstyledHtmlButton)`
  position: absolute;
  right: 0;
  bottom: 0;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  font-size: 14px;
  line-height: 21px;
  font-weight: 500;
  color: ${TAMANU_COLORS.primary};
  white-space: nowrap;
  cursor: pointer;

  &:hover {
    text-decoration: underline;
  }
`;

const DietCardValue = styled.div`
  max-width: calc(100% - 28px);
  overflow: hidden;
  text-overflow: ellipsis;
`;

const AddButton = styled(TextButton)`
  color: ${TAMANU_COLORS.darkestText};
  font-size: 14px;
  line-height: 18px;
`;

const AddButtonText = styled.span`
  text-decoration: underline;
  margin-left: 4px;
`;

const StyledModalFormActionRow = styled(ModalFormActionRow)`
  margin-top: 20px;
`;

const DischargeDateFieldContainer = styled.div`
  display: flex;
  justify-content: center;
`;

const StyledField = styled(Field)`
  width: 350px;
`;

const getReferralSource = ({ referralSource }) =>
  referralSource ? (
    <TranslatedReferenceData
      category="referralSource"
      fallback={referralSource.name}
      value={referralSource.id}
      data-testid="translatedreferencedata-oxsl"
    />
  ) : (
    '-'
  );

const getDiet = ({ diets }) => {
  if (!diets?.length) return '-';

  const dietsDisplay = (
    <DietCardValue data-testid="dietcardvalue-jzea">
      {' '}
      {diets.map((diet, index) => (
        <>
          {!!index && ', '}
          <TranslatedReferenceData
            category="diet"
            fallback={diet.name}
            value={diet.id}
            data-testid={`translatedreferencedata-g2vp-${diet.code}`}
          />
        </>
      ))}
    </DietCardValue>
  );
  return (
    <ThemedTooltip title={dietsDisplay} data-testid="themedtooltip-2ii0">
      {dietsDisplay}
    </ThemedTooltip>
  );
};

const SetDischargeDateModal = ({ encounter, open, onClose }) => {
  const { mutateAsync: updateEncounter } = useUpdateEncounterMutation(encounter.id);
  return (
    <FormModal
      title={
        <TranslatedText
          stringId="encounter.modal.addEstimatedDischargeDate.title"
          fallback="Add estimated discharge date"
        />
      }
      open={open}
      onClose={onClose}
    >
      <Form
        formType={FORM_TYPES.EDIT_FORM}
        onSubmit={async ({ estimatedEndDate }) => {
          await updateEncounter({ estimatedEndDate });
          onClose();
        }}
        render={({ submitForm }) => (
          <>
            <DischargeDateFieldContainer>
              <StyledField
                name="estimatedEndDate"
                label={
                  <TranslatedText
                    stringId="encounter.estimatedDischargeDate.label"
                    fallback="Estimated discharge date"
                  />
                }
                component={DateField}
              />
            </DischargeDateFieldContainer>
            <StyledModalFormActionRow onCancel={onClose} onConfirm={submitForm} />
          </>
        )}
      />
    </FormModal>
  );
};

export const getEncounterType = ({ encounterType }) => (
  <TranslatedEnum enumValues={ENCOUNTER_TYPE_LABELS} value={encounterType} />
);

const LengthOfStayText = styled.span`
  font-weight: 400;
  color: ${props => props.theme.palette.text.darkestText};
`;

/**
 * LOS is derived from stored startDate/endDate. We parse them in the primary (facility)
 * timezone via storedDateTimeToEpochMilliseconds so the result is not affected by the
 * user's browser timezone. When the encounter is still open, "now" is Date.now() (UTC).
 */
const LengthOfStayDisplay = ({ startDate, endDate }) => {
  const { storedDateTimeToEpochMilliseconds } = useDateTime();
  const startMs = storedDateTimeToEpochMilliseconds(startDate);
  const endMs = endDate ? storedDateTimeToEpochMilliseconds(endDate) : Date.now();

  if (startMs === null || (endDate !== null && endMs === null)) return null;

  const duration = intervalToDuration({ start: startMs, end: endMs });
  const totalMinutes = differenceInMinutes(endMs, startMs);

  let formattedDuration;
  if (totalMinutes === 0) {
    formattedDuration = formatDuration(duration, { format: ['seconds'] });
  } else if (totalMinutes < 60) {
    formattedDuration = formatDuration(duration, { format: ['minutes'] });
  } else if (totalMinutes < 1440) {
    formattedDuration = formatDuration(duration, { format: ['hours'] });
  } else {
    // Total elapsed days from the raw millisecond difference, not a calendar-day
    // comparison, so the result doesn't shift by browser timezone near midnight.
    const totalDays = Math.floor(totalMinutes / 1440);
    formattedDuration = formatDuration({ days: totalDays }, { format: ['days'] });
  }

  if (!formattedDuration) return null;

  return (
    <LengthOfStayText>
      (<TranslatedText stringId="encounter.summary.lengthOfStay.label" fallback="LOS" />
      {' - '}
      {formattedDuration})
    </LengthOfStayText>
  );
};

export const EncounterInfoPane = React.memo(({ encounter, getSetting, patientBillingType }) => {
  const { ability } = useAuth();
  const [isEstimatedDischargeModalOpen, setIsEstimatedDischargeModalOpen] = useState(false);
  // Held here rather than remembered, so the less-used details are hidden again whenever the
  // encounter is opened.
  const [areMoreDetailsShown, setAreMoreDetailsShown] = useState(false);
  const canWriteEncounter = ability.can('write', 'Encounter');
  // Emergency encounters show neither of the less-used details, so there is nothing to reveal.
  const isPreAdmission = encounter.encounterType === ENCOUNTER_TYPES.PRE_ADMISSION;
  // A pre-admission shows its patient type and referral source up front, so has nothing to reveal.
  const hasMoreDetails = !isEmergencyPatient(encounter.encounterType) && !isPreAdmission;

  const triage = encounter.triages?.[0];

  return (
    <InfoCard
      inlineValues
      contentPadding={25}
      paddingTop={0}
      headerContent={encounter.plannedLocation && <PlannedMoveActions encounter={encounter} />}
      footerContent={<PrimaryDiagnoses diagnoses={encounter.diagnoses} />}
      data-testid="infocard-o4i8"
    >
      <DetailsGrid data-testid="detailsgrid-encounter">
        <InfoCardColumn data-testid="infocardfirstcolumn-u3u3">
          <InfoCardItem
            label={
              <TranslatedText
                stringId="encounter.summary.encounterType.label"
                fallback="Encounter type"
                data-testid="translatedtext-zxo7"
              />
            }
            value={
              <TranslatedEnum enumValues={ENCOUNTER_TYPE_LABELS} value={encounter.encounterType} />
            }
            icon={encounterTypeIcon}
            data-testid="infocarditem-us9s"
          />
          <InfoCardItem
            label={
              <TranslatedText
                stringId="general.department.label"
                fallback="Department"
                data-testid="translatedtext-0lrt"
              />
            }
            value={getDepartmentName(encounter)}
            icon={departmentIcon}
            data-testid="infocarditem-in64"
          />
          {isEmergencyPatient(encounter.encounterType) && (
            <InfoCardItem
              label={
                <TranslatedText
                  stringId="encounter.summary.triageScore.label"
                  fallback="Triage score"
                  data-testid="translatedtext-l4wd"
                />
              }
              value={triage?.score || '—'}
              icon={triageScoreIcon}
              data-testid="infocarditem-p5t5"
            />
          )}
          {/* Emergency encounters have no more details, and their price list follows the patient type */}
          {(isEmergencyPatient(encounter.encounterType) || isPreAdmission) && (
            <InfoCardItem
              label={
                <TranslatedText
                  stringId="encounter.summary.patientType.label"
                  fallback="Patient type"
                  data-testid="translatedtext-vk46"
                />
              }
              value={patientBillingType}
              icon={patientTypeIcon}
              data-testid="infocarditem-3svu"
            />
          )}
          {/* A pre-admission is held at a placeholder location, which is never shown */}
          {!isPreAdmission && (
            <InfoCardItem
              label={
                <TranslatedText
                  stringId="general.location.label"
                  fallback="Location"
                  data-testid="translatedtext-iwqn"
                />
              }
              value={getFullLocationName(encounter?.location)}
              icon={locationIcon}
              data-testid="infocarditem-82xq"
            />
          )}
          {(isInpatient(encounter?.encounterType) || isPreAdmission) && (
            <InfoCardItem
              label={
                <TranslatedText
                  stringId="encounter.summary.diet.label"
                  fallback="Diet"
                  data-testid="translatedtext-49f7"
                />
              }
              value={getDiet(encounter)}
              icon={dietIcon}
              data-testid="infocarditem-m5lp"
            />
          )}
        </InfoCardColumn>
        <InfoCardColumn data-testid="infocardsecondcolumn-oh1m">
          <InfoCardItem
            label={getEncounterStartDateLabel(encounter.encounterType)}
            value={
              <>
                <DateDisplay
                  date={isPreAdmission ? encounter.plannedAdmissionDate : encounter.startDate}
                  data-testid="datedisplay-fa08"
                />{' '}
                {isInpatient(encounter?.encounterType) && (
                  <LengthOfStayDisplay
                    startDate={encounter.startDate}
                    endDate={encounter.endDate}
                  />
                )}
              </>
            }
            icon={arrivalDateIcon}
            data-testid="infocarditem-18xs"
          />
          {isInpatient(encounter.encounterType) && (
            <InfoCardItem
              label={
                <TranslatedText
                  stringId="encounter.summary.estimatedDischargeDate.label"
                  fallback="Estimated discharge date"
                  data-testid="translatedtext-49f7"
                />
              }
              value={
                encounter.estimatedEndDate ? (
                  <DateDisplay date={encounter.estimatedEndDate} data-testid="datedisplay-fa08" />
                ) : (
                  canWriteEncounter && (
                    <>
                      <AddButton onClick={() => setIsEstimatedDischargeModalOpen(true)}>
                        <PlusIcon fill={TAMANU_COLORS.darkestText} />
                        <AddButtonText>
                          <TranslatedText
                            stringId="encounter.summary.addEstimatedDischargeDate"
                            fallback="Add"
                          />
                        </AddButtonText>
                      </AddButton>
                      <SetDischargeDateModal
                        open={isEstimatedDischargeModalOpen}
                        onClose={() => setIsEstimatedDischargeModalOpen(false)}
                        encounter={encounter}
                      />
                    </>
                  )
                )
              }
              icon={dischargeDateIcon}
            />
          )}
          <InfoCardItem
            label={
              <TranslatedText
                stringId="general.supervisingClinician.label"
                fallback="Supervising :clinician"
                replacements={{
                  clinician: (
                    <TranslatedText
                      stringId="general.localisedField.clinician.label.short"
                      fallback="Clinician"
                      casing="lower"
                      data-testid="translatedtext-fktj"
                    />
                  ),
                }}
                data-testid="translatedtext-ok8u"
              />
            }
            value={encounter.examiner?.displayName || 'Unknown'}
            icon={supervisingClinicianIcon}
            data-testid="infocarditem-fmd5"
          />
          {isEmergencyPatient(encounter.encounterType) ? (
            <>
              <InfoCardItem
                label={
                  <TranslatedText
                    stringId="triage.chiefComplaint.label"
                    fallback="Chief complaint"
                    data-testid="translatedtext-3602"
                  />
                }
                value={
                  <TranslatedReferenceData
                    category="triageReason"
                    value={triage?.chiefComplaint?.id}
                    fallback={triage?.chiefComplaint?.name}
                    placeholder="—"
                  />
                }
                icon={reasonForEncounterIcon}
                data-testid="infocarditem-chiefComplaint"
              />
              <InfoCardItem
                label={
                  <TranslatedText
                    stringId="triage.secondaryComplaint.label"
                    fallback="Secondary complaint"
                    data-testid="translatedtext-3602"
                  />
                }
                value={
                  <TranslatedReferenceData
                    category="triageReason"
                    value={triage?.secondaryComplaint?.id}
                    fallback={triage?.secondaryComplaint?.name}
                    placeholder="—"
                  />
                }
                icon={reasonForEncounterIcon}
                data-testid="infocarditem-secondaryComplaint"
              />
            </>
          ) : (
            <>
              {isPreAdmission && !getSetting(`referralSourceId.hidden`) && (
                <InfoCardItem
                  label={
                    <TranslatedText
                      stringId="general.localisedField.referralSourceId.label"
                      fallback="Referral source"
                    />
                  }
                  value={getReferralSource(encounter)}
                  icon={referralSourceIcon}
                  data-testid="infocarditem-referralSource"
                />
              )}
              <InfoCardItem
                label={
                  <TranslatedText
                    stringId="encounter.reasonForEncounter.label"
                    fallback="Reason for encounter"
                    data-testid="translatedtext-3602"
                  />
                }
                value={encounter.reasonForEncounter}
                icon={reasonForEncounterIcon}
                $whiteSpace="normal"
                // Keeps a long reason clear of the toggle for more details.
                style={{ paddingRight: 104 }}
                data-testid="infocarditem-axjq"
              />
            </>
          )}
        </InfoCardColumn>
        {hasMoreDetails && areMoreDetailsShown && (
          <>
            <InfoCardColumn data-testid="infocardcolumn-more-details-first">
              <InfoCardItem
                label={
                  <TranslatedText
                    stringId="encounter.summary.patientType.label"
                    fallback="Patient type"
                    data-testid="translatedtext-vk46"
                  />
                }
                value={patientBillingType}
                icon={patientTypeIcon}
                data-testid="infocarditem-3svu"
              />
            </InfoCardColumn>
            <InfoCardColumn data-testid="infocardcolumn-more-details-second">
              {!getSetting(`referralSourceId.hidden`) && (
                <InfoCardItem
                  label={
                    <TranslatedText
                      stringId="general.localisedField.referralSourceId.label"
                      fallback="Referral source"
                      data-testid="translatedtext-cwip"
                    />
                  }
                  value={getReferralSource(encounter)}
                  icon={referralSourceIcon}
                  data-testid="infocarditem-n7q6"
                />
              )}
            </InfoCardColumn>
          </>
        )}
      </DetailsGrid>
      {hasMoreDetails && (
        <MoreDetailsToggle
          aria-expanded={areMoreDetailsShown}
          onClick={() => setAreMoreDetailsShown(isShown => !isShown)}
          data-testid="moredetailstoggle-encounter"
        >
          {areMoreDetailsShown ? (
            <>
              <TranslatedText
                stringId="general.action.showLess"
                fallback="Show less"
                data-testid="translatedtext-show-less"
              />
              <ExpandLessIcon fontSize="small" aria-hidden />
            </>
          ) : (
            <>
              <TranslatedText
                stringId="general.action.showMore"
                fallback="Show more"
                data-testid="translatedtext-show-more"
              />
              <ExpandMoreIcon fontSize="small" aria-hidden />
            </>
          )}
        </MoreDetailsToggle>
      )}
    </InfoCard>
  );
});
