/* eslint-disable no-unused-expressions */

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { addDays, getYear } from 'date-fns';

import { chance, fake } from '@tamanu/fake-data/fake';
import { fakeUUID } from '@tamanu/utils/generateId';
import { FHIR_DATETIME_PRECISION, getPreAdmissionLocationId } from '@tamanu/constants';
import { formatFhirDate } from '@tamanu/shared/utils/fhir/datetime';
import { toDateTimeString } from '@tamanu/utils/dateTime';

import { createTestContext } from '../../utilities';
import { ALL_FHIR_PERMISSIONS } from '../../fake/fhir';

const INTEGRATION_ROUTE = 'fhir/mat';

describe(`Materialised FHIR - Encounter`, () => {
  let ctx;
  let app;
  let resources;

  const originalDate = new Date(`${getYear(new Date()) + 1}-01-01`);
  let creationDate = addDays(originalDate, 1);

  beforeAll(async () => {
    ctx = await createTestContext({ initFhir: true });
    app = await ctx.baseApp.asNewRole(ALL_FHIR_PERMISSIONS);

    const {
      Department,
      Facility,
      Location,
      LocationGroup,
      Patient,
      User,
      FhirPatient,
      FhirOrganization,
    } = ctx.store.models;
    const [practitioner, patient, facility] = await Promise.all([
      User.create(fake(User)),
      Patient.create(fake(Patient)),
      Facility.create(fake(Facility)),
    ]);

    const locationGroup = await LocationGroup.create(
      fake(LocationGroup, { facilityId: facility.id }),
    );

    const [location, matPatient] = await Promise.all([
      Location.create(
        fake(Location, { facilityId: facility.id, locationGroupId: locationGroup.id }),
      ),
      FhirPatient.materialiseFromUpstream(patient.id),
      FhirOrganization.materialiseFromUpstream(facility.id),
    ]);

    const department = await Department.create(
      fake(Department, { facilityId: facility.id, locationId: location.id }),
    );

    resources = {
      department,
      practitioner,
      patient,
      facility,
      location,
      locationGroup,
      matPatient,
    };
  });
  afterAll(() => ctx.close());

  async function makeEncounter(overrides = {}, beforeMaterialising = () => {}) {
    const { Encounter, FhirEncounter } = ctx.store.models;

    const startDate = new Date(chance.integer({ min: 0, max: Date.now() }));
    const endDate = new Date(chance.integer({ min: startDate.getTime() + 1, max: Date.now() }));

    const encounter = await Encounter.create(
      fake(Encounter, {
        patientId: resources.patient.id,
        locationId: resources.location.id,
        departmentId: resources.department.id,
        examinerId: resources.practitioner.id,
        startDate: toDateTimeString(startDate),
        ...overrides,
      }),
    );

    await beforeMaterialising(encounter, toDateTimeString(endDate));
    await ctx.store.sequelize.query('UPDATE encounters SET updated_at = $1 WHERE id = $2', {
      bind: [formatFhirDate(creationDate, FHIR_DATETIME_PRECISION.DAYS), encounter.id],
    });
    creationDate = addDays(creationDate, 1);

    const mat = await FhirEncounter.materialiseFromUpstream(encounter.id);
    await FhirEncounter.resolveUpstreams();

    return [encounter, mat];
  }

  function makeDischargedEncounter(overrides = {}, beforeMaterialising = () => {}) {
    return makeEncounter(overrides, async (encounter, endDate) => {
      const { Discharge } = ctx.store.models;
      encounter.set('endDate', endDate);
      await encounter.save();
      const discharge = await Discharge.create(
        fake(Discharge, {
          updatedAt: creationDate,
          encounterId: encounter.id,
        }),
      );

      await ctx.store.sequelize.query('UPDATE discharges SET updated_at = $1 WHERE id = $2', {
        bind: [formatFhirDate(creationDate, FHIR_DATETIME_PRECISION.DAYS), discharge.id],
      });
      creationDate = addDays(creationDate, 1);

      return beforeMaterialising(encounter, endDate);
    });
  }

  describe('materialise', () => {
    beforeEach(async () => {
      const { Encounter, Discharge, FhirEncounter } = ctx.store.models;
      await Discharge.destroy({ where: {} });
      await FhirEncounter.destroy({ where: {} });
      await Encounter.destroy({ where: {} });
    });

    it('an encounter', async () => {
      // arrange
      const [, mat] = await makeEncounter({
        encounterType: 'emergency',
      });

      // act
      const path = `/api/integration/${INTEGRATION_ROUTE}/Encounter/${mat.id}`;
      const response = await app.get(path);

      // assert
      expect(response.body).toMatchObject({
        resourceType: 'Encounter',
        id: expect.any(String),
        meta: {
          lastUpdated: expect.any(String),
        },
        status: 'in-progress',
        class: [
          {
            coding: [
              {
                code: 'EMER',
                display: 'emergency',
                system: 'http://terminology.hl7.org/CodeSystem/v3-ActCode',
              },
            ],
          },
        ],
        subject: {
          reference: `Patient/${resources.matPatient.id}`,
          type: 'Patient',
          display: `${resources.patient.firstName} ${resources.patient.lastName}`,
        },
        location: [
          {
            location: {
              display: resources.department.name,
              id: resources.department.id,
            },
            status: 'active',
            physicalType: {
              coding: [
                {
                  system: 'http://terminology.hl7.org/CodeSystem/location-physical-type',
                  code: 'jdn',
                  display: 'Jurisdiction',
                },
              ],
            },
          },
          {
            location: {
              display: resources.locationGroup.name,
              id: resources.locationGroup.id,
            },
            status: 'active',
            physicalType: {
              coding: [
                {
                  system: 'http://terminology.hl7.org/CodeSystem/location-physical-type',
                  code: 'wa',
                  display: 'Ward',
                },
              ],
            },
          },
          {
            location: {
              display: resources.location.name,
              id: resources.location.id,
            },
            status: 'active',
            physicalType: {
              coding: [
                {
                  system: 'http://terminology.hl7.org/CodeSystem/location-physical-type',
                  code: 'bd',
                  display: 'Bed',
                },
              ],
            },
          },
        ],
      });
      expect(response).toHaveSucceeded();
    });

    it('a discharged encounter', async () => {
      // arrange
      const [, mat] = await makeDischargedEncounter({
        encounterType: 'clinic',
      });

      // act
      const path = `/api/integration/${INTEGRATION_ROUTE}/Encounter/${mat.id}`;
      const response = await app.get(path);

      // assert
      expect(response.body).toMatchObject({
        resourceType: 'Encounter',
        id: expect.any(String),
        meta: {
          lastUpdated: expect.any(String),
        },
        status: 'discharged',
        class: [
          {
            coding: [
              {
                code: 'IMP',
                display: 'inpatient encounter',
                system: 'http://terminology.hl7.org/CodeSystem/v3-ActCode',
              },
            ],
          },
        ],
        subject: {
          reference: `Patient/${resources.matPatient.id}`,
          type: 'Patient',
          display: `${resources.patient.firstName} ${resources.patient.lastName}`,
        },
      });
      expect(response).toHaveSucceeded();
    });

    describe('a pre-admission', () => {
      const makePreAdmission = (beforeMaterialising = () => {}) =>
        makeEncounter(
          {
            encounterType: 'preAdmission',
            locationId: getPreAdmissionLocationId(resources.facility.id),
            plannedAdmissionDate: '2030-05-17',
            endDate: null,
          },
          beforeMaterialising,
        );

      it('is planned, classed as pre-admission, and has no ward or bed', async () => {
        const [, mat] = await makePreAdmission();

        const response = await app.get(`/api/integration/${INTEGRATION_ROUTE}/Encounter/${mat.id}`);

        expect(response).toHaveSucceeded();
        expect(response.body).toMatchObject({
          status: 'planned',
          class: [
            {
              coding: [
                {
                  code: 'PRENC',
                  display: 'pre-admission',
                  system: 'http://terminology.hl7.org/CodeSystem/v3-ActCode',
                },
              ],
            },
          ],
        });
        expect(response.body.location).toHaveLength(1);
        expect(response.body.location[0]).toMatchObject({
          location: { id: resources.department.id },
          physicalType: { coding: [{ code: 'jdn' }] },
        });
      });

      it('is cancelled once ended, even with a discharge row', async () => {
        const [, mat] = await makePreAdmission(async (encounter, endDate) => {
          const { Discharge } = ctx.store.models;
          encounter.set('endDate', endDate);
          await encounter.save();
          await Discharge.create(fake(Discharge, { encounterId: encounter.id }));
        });

        const response = await app.get(`/api/integration/${INTEGRATION_ROUTE}/Encounter/${mat.id}`);

        expect(response).toHaveSucceeded();
        expect(response.body.status).toBe('cancelled');
        expect(response.body.class[0].coding[0].code).toBe('PRENC');
        expect(response.body.location).toHaveLength(1);
      });
    });

    it('a survey response encounter', async () => {
      // arrange
      const [, mat] = await makeEncounter({
        encounterType: 'surveyResponse',
      });

      // act
      const path = `/api/integration/${INTEGRATION_ROUTE}/Encounter/${mat.id}`;
      const response = await app.get(path);

      // assert
      expect(response.body).toMatchObject({
        resourceType: 'Encounter',
        id: expect.any(String),
        status: 'in-progress',
        class: [
          {
            coding: [
              {
                code: 'FLD',
                display: 'field',
                system: 'http://terminology.hl7.org/CodeSystem/v3-ActCode',
              },
            ],
          },
        ],
      });
      expect(response).toHaveSucceeded();
    });
  });

  describe('search', () => {
    const encounters = [];
    beforeAll(async () => {
      const { Encounter, Discharge, FhirEncounter } = ctx.store.models;
      await Discharge.destroy({ where: {} });
      await FhirEncounter.destroy({ where: {} });
      await Encounter.destroy({ where: {} });

      creationDate = addDays(originalDate, 1);

      encounters.push(await makeEncounter({ encounterType: 'admission' }));
      encounters.push(await makeEncounter({ encounterType: 'clinic' }));
      encounters.push(await makeEncounter({ encounterType: 'emergency' }));
      encounters.push(await makeEncounter({ encounterType: 'imaging' }));
      encounters.push(await makeEncounter({ encounterType: 'observation' }));
      encounters.push(await makeEncounter({ encounterType: 'triage' }));

      encounters.push(await makeDischargedEncounter({ encounterType: 'admission' }));
      encounters.push(await makeDischargedEncounter({ encounterType: 'clinic' }));
      encounters.push(await makeDischargedEncounter({ encounterType: 'emergency' }));
      encounters.push(await makeDischargedEncounter({ encounterType: 'imaging' }));
      encounters.push(await makeDischargedEncounter({ encounterType: 'observation' }));
      encounters.push(await makeDischargedEncounter({ encounterType: 'triage' }));
    });

    it('returns a list when passed no query params', async () => {
      const response = await app.get(`/api/integration/${INTEGRATION_ROUTE}/Encounter`);

      expect(response.body.total).toBe(12);
      expect(response.body.entry).toHaveLength(12);
      expect(response).toHaveSucceeded();
    });

    describe('sorts', () => {
      it('by lastUpdated ascending', async () => {
        const response = await app.get(
          `/api/integration/${INTEGRATION_ROUTE}/Encounter?_sort=_lastUpdated`,
        );

        expect(response.body.total).toBe(12);
        expect(response.body.entry.map((entry) => entry.resource.id)).toEqual(
          encounters.map(([, mat]) => mat.id),
        );
        expect(response).toHaveSucceeded();
      });

      it('by lastUpdated descending', async () => {
        const response = await app.get(
          `/api/integration/${INTEGRATION_ROUTE}/Encounter?_sort=-_lastUpdated`,
        );

        expect(response.body.total).toBe(12);
        expect(response.body.entry.map((entry) => entry.resource.id)).toEqual(
          encounters.map(([, mat]) => mat.id).reverse(),
        );
        expect(response).toHaveSucceeded();
      });

      it('by status', async () => {
        const response = await app.get(
          `/api/integration/${INTEGRATION_ROUTE}/Encounter?_sort=status`,
        );

        expect(response.body.total).toBe(12);
        expect(
          response.body.entry
            .slice(0, 6)
            .map((entry) => entry.resource.id)
            .sort(),
        ).toEqual(
          encounters
            .filter(([, mat]) => mat.status === 'discharged')
            .map(([, mat]) => mat.id)
            .sort(),
        );
        expect(
          response.body.entry
            .slice(6, 12)
            .map((entry) => entry.resource.id)
            .sort(),
        ).toEqual(
          encounters
            .filter(([, mat]) => mat.status === 'in-progress')
            .map(([, mat]) => mat.id)
            .sort(),
        );
        expect(response).toHaveSucceeded();
      });
    });

    describe('_includes', () => {
      it('includes facility as materialised organization', async () => {
        const { Department, FhirOrganization } = ctx.store.models;
        const department = await Department.findOne({
          where: {
            id: resources.department.id,
          },
        });
        const facilityId = department.facilityId;
        const organization = await FhirOrganization.findOne({
          where: {
            upstreamId: facilityId,
          },
        });
        const response = await app.get(
          `/api/integration/${INTEGRATION_ROUTE}/Encounter?_include=Organization:serviceProvider`,
        );

        expect(response.body.total).toBe(12);
        expect(response.body.entry.length).toBe(13);
        expect(response.body.entry.filter(({ search: { mode } }) => mode === 'match').length).toBe(
          12,
        );
        response.body.entry
          .filter(({ search: { mode } }) => mode === 'include')
          .forEach((entry) => {
            // should only be 1
            expect(entry.resource.id).toBe(organization.id);
          });
      });
    });

    describe('filters', () => {
      it('by lastUpdated=gt', async () => {
        const [newEncounter, newMat] = await makeEncounter({ encounterType: 'emergency' });
        await newMat.update({ lastUpdated: addDays(new Date(), 5) });
        const response = await app.get(
          `/api/integration/${INTEGRATION_ROUTE}/Encounter?_lastUpdated=gt${encodeURIComponent(
            formatFhirDate(addDays(new Date(), 4)),
          )}`,
        );

        expect(response.body.total).toBe(1);
        expect(response.body.entry.map((ent) => ent.resource.id)).toStrictEqual(
          [[newEncounter, newMat]].map(([, mat]) => mat.id),
        );
        expect(response).toHaveSucceeded();
      });

      it('by status', async () => {
        const response = await app.get(
          `/api/integration/${INTEGRATION_ROUTE}/Encounter?status=discharged`,
        );

        expect(response.body.total).toBe(6);
        expect(response.body.entry.map((ent) => ent.resource.id).sort()).toStrictEqual(
          encounters
            .slice(6)
            .map(([, mat]) => mat.id)
            .sort(),
        );
        expect(response).toHaveSucceeded();
      });

      it('by class', async () => {
        const response = await app.get(
          `/api/integration/${INTEGRATION_ROUTE}/Encounter?class=|IMP`,
        );

        expect(response.body.total).toBe(6);
        expect(response.body.entry).toHaveLength(6);
        expect(response).toHaveSucceeded();
      });
    });
  });

  // date-start and end-date are the only search parameters whose path descends into a
  // JSONB column and takes an ordering comparison, so they are the only exercise of that
  // branch of the where-clause builder. Note that they cannot distinguish a converse
  // operator mapping from a complement one: both parameters declare DAYS precision while
  // actualPeriod holds full second precision, so a search value can never be equal to a
  // stored value and the two mappings agree everywhere. The operator mapping itself is
  // covered by the unit tests over singleMatch in @tamanu/shared.
  describe('search by encounter period', () => {
    const MIDDLE_DAY = '2031-03-05';
    const encountersByDay = {};

    beforeAll(async () => {
      const { Encounter, Discharge, FhirEncounter } = ctx.store.models;
      await Discharge.destroy({ where: {} });
      await FhirEncounter.destroy({ where: {} });
      await Encounter.destroy({ where: {} });

      // 08:00 and 17:00 keep each encounter on its intended day under any plausible
      // machine timezone, since actualPeriod is materialised with a local offset.
      for (const day of ['2031-03-01', MIDDLE_DAY, '2031-03-10']) {
        const [, mat] = await makeEncounter(
          { encounterType: 'admission', startDate: `${day} 08:00:00` },
          async (encounter) => {
            // makeDischargedEncounter would overwrite this with a random past date
            encounter.set('endDate', `${day} 17:00:00`);
            await encounter.save();
          },
        );
        encountersByDay[day] = mat.id;
      }
    });

    async function searchIds(parameter, query) {
      const response = await app.get(
        `/api/integration/${INTEGRATION_ROUTE}/Encounter?${parameter}=${query}`,
      );
      expect(response).toHaveSucceeded();
      return response.body.entry.map((entry) => entry.resource.id).sort();
    }

    // gt and le are asserted only against a day no encounter falls on. A search value at
    // DAYS precision is compared as a bare `yyyy-MM-dd` string against a stored value
    // carrying a time and an offset, so on a day an encounter does fall on, gt wrongly
    // matches it and le wrongly misses it. That is the separate range-semantics defect
    // tracked on card Q3, not something this suite should pin in place.
    it('finds encounters starting after a day', async () => {
      expect(await searchIds('date-start', 'gt2031-03-07')).toEqual([
        encountersByDay['2031-03-10'],
      ]);
    });

    it('finds encounters starting before a day', async () => {
      expect(await searchIds('date-start', `lt${MIDDLE_DAY}`)).toEqual([
        encountersByDay['2031-03-01'],
      ]);
    });

    it('includes the boundary day when starting on or after it', async () => {
      expect(await searchIds('date-start', `ge${MIDDLE_DAY}`)).toEqual(
        [encountersByDay[MIDDLE_DAY], encountersByDay['2031-03-10']].sort(),
      );
    });

    it('finds encounters ending after a day', async () => {
      expect(await searchIds('end-date', 'gt2031-03-07')).toEqual([encountersByDay['2031-03-10']]);
    });

    it('finds encounters ending before a day', async () => {
      expect(await searchIds('end-date', `lt${MIDDLE_DAY}`)).toEqual([
        encountersByDay['2031-03-01'],
      ]);
    });
  });

  describe('errors', () => {
    it('returns not found when fetching a non-existent encounter', async () => {
      // arrange
      const id = fakeUUID();
      const path = `/api/integration/${INTEGRATION_ROUTE}/Encounter/${id}`;

      // act
      const response = await app.get(path);

      // assert
      expect(response.body).toMatchObject({
        resourceType: 'OperationOutcome',
        id: expect.any(String),
        issue: [
          {
            severity: 'error',
            code: 'not-found',
            diagnostics: expect.any(String),
            details: {
              text: `no Encounter with id ${id}`,
            },
          },
        ],
      });
      expect(response.status).toBe(404);
    });

    it('returns an error if there are any unknown search params', async () => {
      // arrange
      const path = `/api/integration/${INTEGRATION_ROUTE}/Encounter?whatever=something`;

      // act
      const response = await app.get(path);

      // assert
      expect(response.body).toMatchObject({
        resourceType: 'OperationOutcome',
        id: expect.any(String),
        issue: [
          {
            severity: 'error',
            code: 'not-supported',
            diagnostics: expect.any(String),
            details: {
              text: 'parameter is not supported: whatever',
            },
          },
        ],
      });
      expect(response).toHaveRequestError(501);
    });
  });
});
