import { describe, expect, it } from 'vitest';
import { ENCOUNTER_TYPES } from '@tamanu/constants';
import { TAMANU_COLORS } from '@tamanu/ui-components';
import { PATIENT_STATUS_COLORS } from '../../app/constants';
import { getEncounterTypeColor, getPatientStatus } from '../../app/utils/getPatientStatus';

describe('getEncounterTypeColor', () => {
  it('is pink for a pre-admission', () => {
    expect(getEncounterTypeColor(ENCOUNTER_TYPES.PRE_ADMISSION)).toBe(TAMANU_COLORS.pink);
  });

  it('leaves a pre-admission without a patient status, as before', () => {
    const patientStatus = getPatientStatus(ENCOUNTER_TYPES.PRE_ADMISSION);
    expect(patientStatus).toBeUndefined();
    expect(PATIENT_STATUS_COLORS[patientStatus]).toBe(TAMANU_COLORS.primary);
  });

  const existingTypes = Object.values(ENCOUNTER_TYPES).filter(
    type => type !== ENCOUNTER_TYPES.PRE_ADMISSION,
  );

  it.each(existingTypes)('keeps the colour %s has always had', encounterType => {
    expect(getEncounterTypeColor(encounterType)).toBe(
      PATIENT_STATUS_COLORS[getPatientStatus(encounterType)],
    );
  });

  it('uses the fallback colour a caller supplies for an existing type', () => {
    expect(getEncounterTypeColor(ENCOUNTER_TYPES.CLINIC, '#123456')).toBe('#123456');
  });
});
