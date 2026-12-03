import { describe, expect, it } from 'vitest';
import { getPreAdmissionLocationId } from '@tamanu/constants';
import { getNewVaccineLocationDefaults } from '../../app/forms/VaccineForm';

const vaccinationDefaults = {
  locationGroupId: 'default-group',
  locationId: 'default-location',
  departmentId: 'default-department',
};

describe('getNewVaccineLocationDefaults', () => {
  it('takes no encounter-derived area or location for an encounter at the pre-admission placeholder', () => {
    const encounter = {
      locationId: getPreAdmissionLocationId('facility-1'),
      location: {
        id: getPreAdmissionLocationId('facility-1'),
        locationGroup: { id: 'group-1' },
      },
    };
    expect(getNewVaccineLocationDefaults(encounter, vaccinationDefaults)).toEqual({
      locationGroupId: 'default-group',
      locationId: 'default-location',
    });
    expect(getNewVaccineLocationDefaults(encounter, undefined)).toEqual({
      locationGroupId: undefined,
      locationId: undefined,
    });
  });

  it("defaults to the encounter's location and area for an ordinary encounter", () => {
    const encounter = {
      locationId: 'location-1',
      location: { id: 'location-1', locationGroup: { id: 'group-1' } },
    };
    expect(getNewVaccineLocationDefaults(encounter, vaccinationDefaults)).toEqual({
      locationGroupId: 'group-1',
      locationId: 'location-1',
    });
  });

  it('uses the vaccination defaults when there is no current encounter', () => {
    expect(getNewVaccineLocationDefaults(undefined, vaccinationDefaults)).toEqual({
      locationGroupId: 'default-group',
      locationId: 'default-location',
    });
  });
});
