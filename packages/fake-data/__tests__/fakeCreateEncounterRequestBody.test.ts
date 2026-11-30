import { describe, expect, it } from 'vitest';
import { ENCOUNTER_TYPES } from '@tamanu/constants';
import { createEncounterSchema } from '@tamanu/shared/schemas/facility/requests/createEncounter.schema';

import { fakeCreateEncounterRequestBody } from '../src/fake/fakeRequest/createEncounter';

describe('fakeCreateEncounterRequestBody', () => {
  const bodies = Array.from({ length: 300 }, () =>
    fakeCreateEncounterRequestBody({
      patientId: 'patient-id',
      examinerId: 'examiner-id',
      locationId: 'location-id',
      departmentId: 'department-id',
    }),
  );

  it('always produces a body the create schema accepts', () => {
    for (const body of bodies) {
      const result = createEncounterSchema.safeParse(body);
      expect(result.success, JSON.stringify(result.error?.issues)).toBe(true);
    }
  });

  it('never produces a pre-admission', () => {
    expect(bodies.some(body => body.encounterType === ENCOUNTER_TYPES.PRE_ADMISSION)).toBe(false);
  });

  it('keeps the start date and location populated', () => {
    for (const body of bodies) {
      expect(body.startDate).toBeTruthy();
      expect(body.locationId).toBe('location-id');
    }
  });
});
