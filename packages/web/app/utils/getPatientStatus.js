import { ENCOUNTER_TYPE_PATIENT_STATUSES, ENCOUNTER_TYPES, PATIENT_STATUSES } from '@tamanu/constants';
import { PATIENT_STATUS, PATIENT_STATUS_COLORS } from '../constants';
import { Colors } from '../constants/styles';

// The web's PATIENT_STATUS values are what callers compare getPatientStatus against and key colours
// by. PATIENT_STATUS_LABELS reads the same today, but it's translation fallback text, so it's kept
// separate: rewording a label must not change these comparisons.
const STATUS_TO_LABEL = {
  [PATIENT_STATUSES.INPATIENT]: PATIENT_STATUS.INPATIENT,
  [PATIENT_STATUSES.OUTPATIENT]: PATIENT_STATUS.OUTPATIENT,
  [PATIENT_STATUSES.EMERGENCY]: PATIENT_STATUS.EMERGENCY,
};

export const getPatientStatus = encounterType => {
  if (!encounterType) {
    return '';
  }
  return STATUS_TO_LABEL[ENCOUNTER_TYPE_PATIENT_STATUSES[encounterType]];
};

/**
 * The colour that represents an encounter of this type. A pre-admission carries no patient status,
 * so it is pink; every other type uses its patient status colour, or `fallbackColor` where a
 * caller has long drawn that type in a shade of its own.
 */
export const getEncounterTypeColor = (encounterType, fallbackColor) => {
  if (encounterType === ENCOUNTER_TYPES.PRE_ADMISSION) {
    return Colors.pink;
  }
  return fallbackColor ?? PATIENT_STATUS_COLORS[getPatientStatus(encounterType)];
};
