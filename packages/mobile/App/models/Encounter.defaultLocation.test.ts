import { Database } from '~/infra/db';
import { fakePatient, fakeUser } from '/root/tests/helpers/fake';
import { writeConfig } from '~/services/config';
import { Encounter } from './Encounter';

// Every facility has a hidden Pre-admission placeholder location (visibilityStatus 'system'),
// which syncs down to mobile. It must never be picked as an encounter's default location.
describe('Encounter.createEncounter default location', () => {
  let patientId: string;
  let userId: string;

  const clearLocationsAndEncounters = async () => {
    await Database.client.query('PRAGMA foreign_keys = OFF;');
    await Database.models.Encounter.clear();
    await Database.models.Location.clear();
    await Database.client.query('PRAGMA foreign_keys = ON;');
  };

  const addFacility = async (name: string) => {
    const facility = await Database.models.Facility.createAndSaveOne({ name });
    await writeConfig('facilityId', facility.id);
    await Database.models.Department.createAndSaveOne({
      name: `${name} Dept`,
      facility: facility.id,
    });
    return facility;
  };

  beforeAll(async () => {
    await Database.connect();
    const user = fakeUser();
    await Database.models.User.insert(user);
    userId = user.id;
    const patient = fakePatient();
    await Database.models.Patient.insert(patient);
    patientId = patient.id;
  });

  beforeEach(async () => {
    await clearLocationsAndEncounters();
  });

  it('skips the placeholder location and uses a current one', async () => {
    const facility = await addFacility('Placeholder And Current');
    // Inserted first, so an unfiltered lookup would find it first
    await Database.models.Location.createAndSaveOne({
      name: 'Pre-admission',
      visibilityStatus: 'system',
      facility: facility.id,
    });
    const current = await Database.models.Location.createAndSaveOne({
      name: 'Ward 1',
      visibilityStatus: 'current',
      facility: facility.id,
    });

    const encounter = await Encounter.createEncounter(patientId, userId);

    expect(encounter.location).toBe(current.id);
  });

  it('throws the no-default-location error when only the placeholder exists', async () => {
    const facility = await addFacility('Placeholder Only');
    await Database.models.Location.createAndSaveOne({
      name: 'Pre-admission',
      visibilityStatus: 'system',
      facility: facility.id,
    });

    await expect(Encounter.createEncounter(patientId, userId)).rejects.toThrow(
      `No default Location is configured for facility: ${facility.id}`,
    );
  });
});
