import { describe, expect, it } from 'vitest';
import { getPreAdmissionLocationId } from '@tamanu/constants';
import { getNewProcedureLocationDefaults } from '../../app/components/ProcedureModal';

describe('getNewProcedureLocationDefaults', () => {
  it('leaves the location unset for an encounter at the pre-admission placeholder', () => {
    const encounter = {
      locationId: getPreAdmissionLocationId('facility-1'),
      location: { locationGroup: { id: 'group-1' } },
    };
    expect(getNewProcedureLocationDefaults(encounter)).toEqual({});
  });

  it("defaults to the encounter's location and area for an ordinary encounter", () => {
    const encounter = { locationId: 'location-1', location: { locationGroup: { id: 'group-1' } } };
    expect(getNewProcedureLocationDefaults(encounter)).toEqual({
      locationId: 'location-1',
      locationGroup: 'group-1',
    });
  });
});
