import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import {
  ENCOUNTER_TYPES,
  getPreAdmissionLocationCode,
  getPreAdmissionLocationId,
  isPreAdmissionLocationId,
  PRE_ADMISSION_LOCATION_NAME,
  VISIBILITY_STATUSES,
} from '@tamanu/constants';
import { fake } from '@tamanu/fake-data/fake';

import { closeDatabase, createTestDatabase } from '../utilities';

// spec: specs/encounters/pre-admission.md
describe('pre-admission placeholder location helpers', () => {
  it('derives the id and code from the facility id', () => {
    expect(getPreAdmissionLocationId('abc')).toBe('location-preadmission-abc');
    expect(getPreAdmissionLocationCode('abc')).toBe('preadmission-abc');
    expect(PRE_ADMISSION_LOCATION_NAME).toBe('Pre-admission');
  });

  it('recognises a placeholder location id', () => {
    expect(isPreAdmissionLocationId(getPreAdmissionLocationId('abc'))).toBe(true);
    expect(isPreAdmissionLocationId('some-other-location')).toBe(false);
    expect(isPreAdmissionLocationId(null)).toBe(false);
    expect(isPreAdmissionLocationId(undefined)).toBe(false);
  });
});

describe('pre-admission database layer', () => {
  let models;
  let sequelize;

  beforeAll(async () => {
    ({ models, sequelize } = await createTestDatabase());
  });
  afterAll(async () => {
    await closeDatabase();
  });

  describe('placeholder location', () => {
    let facility;
    beforeEach(async () => {
      facility = await models.Facility.create(fake(models.Facility));
    });

    it('is created with every facility', async () => {
      const placeholders = await models.Location.findAll({
        where: { facilityId: facility.id, id: getPreAdmissionLocationId(facility.id) },
      });
      expect(placeholders).toHaveLength(1);
      expect(placeholders[0]).toMatchObject({
        id: getPreAdmissionLocationId(facility.id),
        code: getPreAdmissionLocationCode(facility.id),
        name: PRE_ADMISSION_LOCATION_NAME,
        facilityId: facility.id,
        locationGroupId: null,
        maxOccupancy: null,
        visibilityStatus: VISIBILITY_STATUSES.SYSTEM,
      });
    });

    it('is the only location a new facility gets', async () => {
      expect(await models.Location.count({ where: { facilityId: facility.id } })).toBe(1);
    });

    it('creating it again is a no-op', async () => {
      await sequelize.query(
        `INSERT INTO locations (id, code, name, facility_id, visibility_status)
         VALUES (:id, :code, 'Other', :facilityId, 'current') ON CONFLICT (id) DO NOTHING`,
        {
          replacements: {
            id: getPreAdmissionLocationId(facility.id),
            code: getPreAdmissionLocationCode(facility.id),
            facilityId: facility.id,
          },
        },
      );
      const placeholder = await models.Location.findByPk(getPreAdmissionLocationId(facility.id));
      expect(placeholder.name).toBe(PRE_ADMISSION_LOCATION_NAME);
      expect(await models.Location.count({ where: { facilityId: facility.id } })).toBe(1);
    });
  });

  describe('Encounter planned admission date', () => {
    const buildEncounter = async overrides => {
      const facility = await models.Facility.create(fake(models.Facility));
      const [patient, department, examiner] = await Promise.all([
        models.Patient.create(fake(models.Patient)),
        models.Department.create(fake(models.Department, { facilityId: facility.id })),
        models.User.create(fake(models.User)),
      ]);
      return fake(models.Encounter, {
        patientId: patient.id,
        departmentId: department.id,
        examinerId: examiner.id,
        locationId: getPreAdmissionLocationId(facility.id),
        ...overrides,
      });
    };

    it('rejects a pre-admission without a planned admission date', async () => {
      const data = await buildEncounter({
        encounterType: ENCOUNTER_TYPES.PRE_ADMISSION,
        plannedAdmissionDate: null,
      });
      await expect(models.Encounter.create(data)).rejects.toThrow(/planned admission date/);
    });

    it('saves a pre-admission with a planned admission date', async () => {
      const data = await buildEncounter({
        encounterType: ENCOUNTER_TYPES.PRE_ADMISSION,
        plannedAdmissionDate: '2030-05-17',
      });
      const encounter = await models.Encounter.create(data);
      const reloaded = await models.Encounter.findByPk(encounter.id);
      expect(reloaded.plannedAdmissionDate).toBe('2030-05-17');
    });

    it('does not require it for other encounter types', async () => {
      const data = await buildEncounter({
        encounterType: ENCOUNTER_TYPES.ADMISSION,
        plannedAdmissionDate: null,
      });
      // Only a pre-admission may sit in the placeholder, so the admission goes in a real location
      const { facilityId } = await models.Department.findByPk(data.departmentId);
      const ward = await models.Location.create(fake(models.Location, { facilityId }));
      data.locationId = ward.id;
      const encounter = await models.Encounter.create(data);
      expect(encounter.plannedAdmissionDate).toBeNull();
    });
  });

  describe('Encounter in the pre-admission placeholder location', () => {
    const buildInFacility = async () => {
      const facility = await models.Facility.create(fake(models.Facility));
      const [patient, department, examiner, ward] = await Promise.all([
        models.Patient.create(fake(models.Patient)),
        models.Department.create(fake(models.Department, { facilityId: facility.id })),
        models.User.create(fake(models.User)),
        models.Location.create(fake(models.Location, { facilityId: facility.id })),
      ]);
      const placeholderLocationId = getPreAdmissionLocationId(facility.id);
      const buildEncounter = overrides =>
        fake(models.Encounter, {
          patientId: patient.id,
          departmentId: department.id,
          examinerId: examiner.id,
          locationId: ward.id,
          plannedLocationId: null,
          plannedAdmissionDate: null,
          endDate: null,
          ...overrides,
        });
      return { placeholderLocationId, ward, examiner, buildEncounter };
    };

    it('refuses an ordinary encounter created in the placeholder', async () => {
      const { placeholderLocationId, buildEncounter } = await buildInFacility();
      await expect(
        models.Encounter.create(
          buildEncounter({
            encounterType: ENCOUNTER_TYPES.TRIAGE,
            locationId: placeholderLocationId,
          }),
        ),
      ).rejects.toThrow(/Only a pre-admission can be in the pre-admission location/);
    });

    it('refuses an encounter planned to move into the placeholder', async () => {
      const { placeholderLocationId, buildEncounter } = await buildInFacility();
      await expect(
        models.Encounter.create(
          buildEncounter({
            encounterType: ENCOUNTER_TYPES.CLINIC,
            plannedLocationId: placeholderLocationId,
          }),
        ),
      ).rejects.toThrow(/Only a pre-admission can be in the pre-admission location/);
    });

    it('refuses a pre-admission planned to move into the placeholder', async () => {
      const { placeholderLocationId, buildEncounter } = await buildInFacility();
      await expect(
        models.Encounter.create(
          buildEncounter({
            encounterType: ENCOUNTER_TYPES.PRE_ADMISSION,
            plannedAdmissionDate: '2030-05-17',
            locationId: placeholderLocationId,
            plannedLocationId: placeholderLocationId,
          }),
        ),
      ).rejects.toThrow(/Only a pre-admission can be in the pre-admission location/);
    });

    it('refuses moving an ordinary encounter into the placeholder on update', async () => {
      const { placeholderLocationId, examiner, buildEncounter } = await buildInFacility();
      const encounter = await models.Encounter.create(
        buildEncounter({ encounterType: ENCOUNTER_TYPES.CLINIC }),
      );
      await expect(
        encounter.update({ locationId: placeholderLocationId }, examiner),
      ).rejects.toThrow(/Only a pre-admission can be in the pre-admission location/);
    });

    it('refuses retyping a pre-admission while it is still in the placeholder', async () => {
      const { placeholderLocationId, examiner, buildEncounter } = await buildInFacility();
      const encounter = await models.Encounter.create(
        buildEncounter({
          encounterType: ENCOUNTER_TYPES.PRE_ADMISSION,
          plannedAdmissionDate: '2030-05-17',
          locationId: placeholderLocationId,
        }),
      );
      await expect(
        encounter.update({ encounterType: ENCOUNTER_TYPES.ADMISSION }, examiner),
      ).rejects.toThrow(/Only a pre-admission can be in the pre-admission location/);
    });

    it('lets an ordinary encounter already in the placeholder be closed', async () => {
      // A synced create skips validation, so such a row can exist
      const { placeholderLocationId, examiner, buildEncounter } = await buildInFacility();
      const encounter = await models.Encounter.create(
        buildEncounter({
          encounterType: ENCOUNTER_TYPES.CLINIC,
          locationId: placeholderLocationId,
        }),
        { validate: false },
      );
      await encounter.update({ endDate: '2030-05-17 10:00:00' }, examiner);
      const reloaded = await models.Encounter.findByPk(encounter.id);
      expect(reloaded.endDate).toBe('2030-05-17 10:00:00');
    });

    it('still refuses changing an ordinary encounter already in the placeholder', async () => {
      const { placeholderLocationId, examiner, buildEncounter } = await buildInFacility();
      const encounter = await models.Encounter.create(
        buildEncounter({
          encounterType: ENCOUNTER_TYPES.CLINIC,
          locationId: placeholderLocationId,
        }),
        { validate: false },
      );
      await expect(
        encounter.update({ encounterType: ENCOUNTER_TYPES.ADMISSION }, examiner),
      ).rejects.toThrow(/Only a pre-admission can be in the pre-admission location/);
    });

    it('admits a pre-admission into a ward in one update', async () => {
      const { placeholderLocationId, ward, examiner, buildEncounter } = await buildInFacility();
      const encounter = await models.Encounter.create(
        buildEncounter({
          encounterType: ENCOUNTER_TYPES.PRE_ADMISSION,
          plannedAdmissionDate: '2030-05-17',
          locationId: placeholderLocationId,
        }),
      );
      await encounter.update(
        { encounterType: ENCOUNTER_TYPES.ADMISSION, locationId: ward.id },
        examiner,
      );
      const reloaded = await models.Encounter.findByPk(encounter.id);
      expect(reloaded).toMatchObject({
        encounterType: ENCOUNTER_TYPES.ADMISSION,
        locationId: ward.id,
      });
    });
  });
});
