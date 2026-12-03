import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import config from 'config';
import { addMonths } from 'date-fns';

import {
  ADMINISTRATION_FREQUENCIES,
  DRUG_ROUTES,
  ENCOUNTER_TYPES,
  NOTE_TYPES,
  PORTAL_SURVEY_ASSIGNMENTS_STATUSES,
  REFERENCE_TYPES,
  VISIBILITY_STATUSES,
  getPreAdmissionLocationCode,
  getPreAdmissionLocationId,
  PRE_ADMISSION_LOCATION_NAME,
} from '@tamanu/constants';
import { createDummyTriage } from '@tamanu/database/demoData';
import { getStoredNoteDateFormatters } from '@tamanu/database/utils/storedNoteDateFormatters';
import { fake } from '@tamanu/fake-data/fake';
import { settingsCache } from '@tamanu/settings';
import { selectFacilityIds } from '@tamanu/utils/selectFacilityIds';
import { getCurrentDateTimeString, toDateString } from '@tamanu/utils/dateTime';

import { createTestContext } from '../utilities';

describe('Pre-admission', () => {
  const [facilityId] = selectFacilityIds(config);
  const placeholderLocationId = getPreAdmissionLocationId(facilityId);
  const plannedAdmissionDate = toDateString(addMonths(new Date(), 1));

  let ctx;
  let models;
  let baseApp;
  let app;
  let department;
  let ward;

  const setPreAdmissionEnabled = async isEnabled => {
    await models.Setting.set('features.preAdmission', isEnabled);
    settingsCache.reset();
  };

  const createPatient = () => models.Patient.create(fake(models.Patient));

  const preAdmissionBody = (patient, overrides = {}) => ({
    facilityId,
    encounterType: ENCOUNTER_TYPES.PRE_ADMISSION,
    patientId: patient.id,
    examinerId: app.user.id,
    departmentId: department.id,
    plannedAdmissionDate,
    ...overrides,
  });

  const createPreAdmission = async (overrides = {}) => {
    const patient = await createPatient();
    const result = await app.post('/api/encounter').send(preAdmissionBody(patient, overrides));
    expect(result).toHaveSucceeded();
    return { patient, encounterId: result.body.id };
  };

  const fetchNotes = async encounterId =>
    (await models.Note.findAll({ where: { recordId: encounterId, recordType: 'Encounter' } })).map(
      note => note.content,
    );

  beforeAll(async () => {
    ctx = await createTestContext();
    models = ctx.models;
    baseApp = ctx.baseApp;
    app = await baseApp.asRole('practitioner');

    // The test facility may predate the provisioning hook, so make sure its placeholder exists
    if (!(await models.Location.findByPk(placeholderLocationId))) {
      await models.Location.create(
        fake(models.Location, {
          id: placeholderLocationId,
          code: getPreAdmissionLocationCode(facilityId),
          name: PRE_ADMISSION_LOCATION_NAME,
          facilityId,
          locationGroupId: null,
          maxOccupancy: null,
          visibilityStatus: VISIBILITY_STATUSES.SYSTEM,
        }),
      );
    }
    department = await models.Department.create(fake(models.Department, { facilityId }));
    const locationGroup = await models.LocationGroup.create(
      fake(models.LocationGroup, { facilityId }),
    );
    ward = await models.Location.create(
      fake(models.Location, { facilityId, locationGroupId: locationGroup.id }),
    );
  });

  afterAll(async () => {
    await setPreAdmissionEnabled(false);
    await ctx.close();
  });

  describe('POST /encounter', () => {
    describe('with the feature off', () => {
      beforeEach(() => setPreAdmissionEnabled(false));

      it('is refused', async () => {
        const patient = await createPatient();
        const result = await app.post('/api/encounter').send(preAdmissionBody(patient));
        expect(result).toHaveRequestError();
        expect(await models.Encounter.count({ where: { patientId: patient.id } })).toBe(0);
      });
    });

    describe('with the feature on', () => {
      beforeEach(() => setPreAdmissionEnabled(true));

      it.each([['__proto__'], ['constructor'], ['global'], ['not-a-facility']])(
        'is refused as a client error for the facility %s',
        async unknownFacilityId => {
          const patient = await createPatient();
          const result = await app
            .post('/api/encounter')
            .send(preAdmissionBody(patient, { facilityId: unknownFacilityId }));
          expect(result).toHaveRequestError();
          expect(result.status).toBeLessThan(500);
          expect(result.body.error.message).toMatch(/A facility of this server is required/);
          expect(await models.Encounter.count({ where: { patientId: patient.id } })).toBe(0);
        },
      );

      it('is refused without a planned admission date', async () => {
        const patient = await createPatient();
        const result = await app
          .post('/api/encounter')
          .send(preAdmissionBody(patient, { plannedAdmissionDate: undefined }));
        expect(result).toHaveRequestError();
      });

      it('treats empty optional fields as not given', async () => {
        const patient = await createPatient();
        const result = await app.post('/api/encounter').send(
          preAdmissionBody(patient, {
            patientBillingTypeId: '',
            referralSourceId: null,
            reasonForEncounter: '',
          }),
        );
        expect(result).toHaveSucceeded();
        const encounter = await models.Encounter.findByPk(result.body.id);
        expect(encounter.patientBillingTypeId).toBeNull();
        expect(encounter.referralSourceId).toBeNull();
      });

      it('is refused with an empty planned admission date', async () => {
        const patient = await createPatient();
        const result = await app
          .post('/api/encounter')
          .send(preAdmissionBody(patient, { plannedAdmissionDate: '' }));
        expect(result).toHaveRequestError();
        expect(await models.Encounter.count({ where: { patientId: patient.id } })).toBe(0);
      });

      it('is refused with a location', async () => {
        const patient = await createPatient();
        const result = await app
          .post('/api/encounter')
          .send(preAdmissionBody(patient, { locationId: ward.id }));
        expect(result).toHaveRequestError();
        expect(await models.Encounter.count({ where: { patientId: patient.id } })).toBe(0);
      });

      it('is refused when the facility has no placeholder location yet', async () => {
        const patient = await createPatient();
        await models.Location.destroy({ where: { id: placeholderLocationId } });
        try {
          const result = await app.post('/api/encounter').send(preAdmissionBody(patient));
          expect(result).toHaveRequestError();
          expect(result.body.error.message).toMatch(/not yet available/);
        } finally {
          await models.Location.restore({ where: { id: placeholderLocationId } });
        }
      });

      it('lands in the placeholder location, starting now', async () => {
        const before = getCurrentDateTimeString();
        const patient = await createPatient();
        const result = await app.post('/api/encounter').send(
          preAdmissionBody(patient, {
            startDate: '2001-01-01 00:00:00', // ignored
          }),
        );
        expect(result).toHaveSucceeded();

        const encounter = await models.Encounter.findByPk(result.body.id);
        expect(encounter.encounterType).toBe(ENCOUNTER_TYPES.PRE_ADMISSION);
        expect(encounter.locationId).toBe(placeholderLocationId);
        expect(encounter.plannedAdmissionDate).toBe(plannedAdmissionDate);
        expect(encounter.startDate >= before).toBe(true);
        expect(encounter.endDate).toBeNull();
      });

      it('is refused when the patient already has an active encounter', async () => {
        const patient = await createPatient();
        await models.Encounter.create(
          fake(models.Encounter, {
            patientId: patient.id,
            locationId: ward.id,
            departmentId: department.id,
            examinerId: app.user.id,
            encounterType: ENCOUNTER_TYPES.CLINIC,
            endDate: null,
          }),
        );
        const result = await app.post('/api/encounter').send(preAdmissionBody(patient));
        expect(result).toHaveRequestError();
      });

      it('stops a clinic encounter being created while it is active', async () => {
        const { patient } = await createPreAdmission();
        const result = await app.post('/api/encounter').send({
          facilityId,
          encounterType: ENCOUNTER_TYPES.CLINIC,
          patientId: patient.id,
          examinerId: app.user.id,
          departmentId: department.id,
          locationId: ward.id,
          startDate: getCurrentDateTimeString(),
        });
        expect(result).toHaveRequestError();
      });

      it('refuses a planned admission date on any other type', async () => {
        const patient = await createPatient();
        const result = await app.post('/api/encounter').send({
          facilityId,
          encounterType: ENCOUNTER_TYPES.CLINIC,
          patientId: patient.id,
          examinerId: app.user.id,
          departmentId: department.id,
          locationId: ward.id,
          startDate: getCurrentDateTimeString(),
          plannedAdmissionDate,
        });
        expect(result).toHaveRequestError();
      });

      it.each([['locationId'], ['plannedLocationId']])(
        'refuses another type in the placeholder as %s',
        async field => {
          const patient = await createPatient();
          const result = await app.post('/api/encounter').send({
            facilityId,
            encounterType: ENCOUNTER_TYPES.ADMISSION,
            patientId: patient.id,
            examinerId: app.user.id,
            departmentId: department.id,
            locationId: ward.id,
            startDate: getCurrentDateTimeString(),
            [field]: placeholderLocationId,
          });
          expect(result).toHaveRequestError();
          expect(await models.Encounter.count({ where: { patientId: patient.id } })).toBe(0);
        },
      );

      it('still creates an ordinary encounter', async () => {
        const patient = await createPatient();
        const result = await app.post('/api/encounter').send({
          facilityId,
          encounterType: ENCOUNTER_TYPES.CLINIC,
          patientId: patient.id,
          examinerId: app.user.id,
          departmentId: department.id,
          locationId: ward.id,
          startDate: getCurrentDateTimeString(),
        });
        expect(result).toHaveSucceeded();
      });
    });
  });

  describe('with invoicing on', () => {
    beforeEach(async () => {
      await setPreAdmissionEnabled(true);
      await models.Setting.set('features.invoicing.enabled', true);
      settingsCache.reset();
    });

    afterEach(async () => {
      await models.Setting.set('features.invoicing.enabled', false);
      settingsCache.reset();
    });

    it('opens an invoice on creation', async () => {
      const { encounterId } = await createPreAdmission();
      const invoice = await models.Invoice.findOne({ where: { encounterId } });
      expect(invoice).toBeTruthy();
    });
  });

  describe('recording in the present', () => {
    beforeEach(() => setPreAdmissionEnabled(true));

    it('accepts a note on a pre-admission planned for next month', async () => {
      const { encounterId } = await createPreAdmission();
      const result = await app.post(`/api/encounter/${encounterId}/notes`).send({
        noteTypeId: NOTE_TYPES.TREATMENT_PLAN,
        content: 'Bring previous scans',
        authorId: app.user.id,
      });
      expect(result).toHaveSucceeded();
    });

    it('accepts a prescription starting today', async () => {
      const { encounterId } = await createPreAdmission();
      const medication = await models.ReferenceData.create(
        fake(models.ReferenceData, { type: REFERENCE_TYPES.DRUG }),
      );
      await models.ReferenceDrug.create(
        fake(models.ReferenceDrug, {
          referenceDataId: medication.id,
          isSensitive: false,
          dosingUnit: 'mg',
          dispensingUnit: 'Tablet',
        }),
      );
      const result = await app.post(`/api/medication/encounterPrescription/${encounterId}`).send({
        medicationId: medication.id,
        prescriberId: app.user.id,
        doseAmount: 1,
        frequency: ADMINISTRATION_FREQUENCIES.IMMEDIATELY,
        route: DRUG_ROUTES.oral,
        date: toDateString(new Date()),
        startDate: getCurrentDateTimeString(),
      });
      expect(result).toHaveSucceeded();
    });
  });

  describe('PUT /encounter/:id', () => {
    beforeEach(() => setPreAdmissionEnabled(true));

    it('does not wait for a transaction that only references the encounter row', async () => {
      const patient = await createPatient();
      const created = await app.post('/api/encounter').send({
        facilityId,
        encounterType: ENCOUNTER_TYPES.CLINIC,
        patientId: patient.id,
        examinerId: app.user.id,
        departmentId: department.id,
        locationId: ward.id,
        startDate: getCurrentDateTimeString(),
      });
      expect(created).toHaveSucceeded();
      const encounterId = created.body.id;

      // Inserting a child row takes this lock on the encounter for its foreign key check
      const holder = await ctx.sequelize.transaction();
      try {
        await ctx.sequelize.query('SELECT id FROM encounters WHERE id = :id FOR KEY SHARE', {
          replacements: { id: encounterId },
          transaction: holder,
        });
        const outcome = await Promise.race([
          app
            .put(`/api/encounter/${encounterId}`)
            .send({ reasonForEncounter: 'edited' })
            .then(result => ({ result })),
          new Promise(resolve => {
            setTimeout(() => resolve({ timedOut: true }), 15000);
          }),
        ]);
        expect(outcome.timedOut).toBeUndefined();
        expect(outcome.result).toHaveSucceeded();
      } finally {
        await holder.commit();
      }
    });

    it('edits the planned admission date', async () => {
      const { encounterId } = await createPreAdmission();
      const newDate = toDateString(addMonths(new Date(), 2));
      const result = await app
        .put(`/api/encounter/${encounterId}`)
        .send({ plannedAdmissionDate: newDate });
      expect(result).toHaveSucceeded();
      const encounter = await models.Encounter.findByPk(encounterId);
      expect(encounter.plannedAdmissionDate).toBe(newDate);
    });

    // The note is written in the server's own date format, which follows its locale
    const toNoteDate = isoDate => getStoredNoteDateFormatters(models.Setting).formatShort(isoDate);

    it('records a change of planned admission date in a system note', async () => {
      const { encounterId } = await createPreAdmission();
      const oldDate = (await models.Encounter.findByPk(encounterId)).plannedAdmissionDate;
      const newDate = toDateString(addMonths(new Date(), 5));
      const result = await app
        .put(`/api/encounter/${encounterId}`)
        .send({ plannedAdmissionDate: newDate });
      expect(result).toHaveSucceeded();
      const line = (await fetchNotes(encounterId))
        .join('\n')
        .split('\n')
        .find(text => text.includes('planned admission date'));
      expect(line).toBeDefined();
      expect(line).toContain(await toNoteDate(oldDate));
      expect(line).toContain(await toNoteDate(newDate));
    });

    it('writes no planned admission date note when the date is unchanged', async () => {
      const { encounterId } = await createPreAdmission();
      const { plannedAdmissionDate } = await models.Encounter.findByPk(encounterId);
      const result = await app
        .put(`/api/encounter/${encounterId}`)
        .send({ plannedAdmissionDate, reasonForEncounter: 'Updated reason' });
      expect(result).toHaveSucceeded();
      expect((await fetchNotes(encounterId)).join('\n')).not.toContain('planned admission date');
    });

    it.each([
      ['an invalid planned admission date', { plannedAdmissionDate: 'next month' }],
      ['a change to any type but admission', { encounterType: ENCOUNTER_TYPES.CLINIC }],
      ['a discharge end date', { endDate: getCurrentDateTimeString() }],
      ['a discharge', { discharge: { dischargerId: 'anyone' } }],
      ['a location without a type change', () => ({ locationId: ward.id })],
      ['a planned location without a type change', () => ({ plannedLocationId: ward.id })],
      ['admitting without a location', { encounterType: ENCOUNTER_TYPES.ADMISSION }],
      [
        'admitting into the placeholder location',
        () => ({ encounterType: ENCOUNTER_TYPES.ADMISSION, locationId: placeholderLocationId }),
      ],
      [
        'admitting with a planned move',
        () => ({
          encounterType: ENCOUNTER_TYPES.ADMISSION,
          locationId: ward.id,
          plannedLocationId: ward.id,
        }),
      ],
    ])('refuses %s', async (_name, bodyOrFactory) => {
      const { encounterId } = await createPreAdmission();
      const body = typeof bodyOrFactory === 'function' ? bodyOrFactory() : bodyOrFactory;
      const result = await app.put(`/api/encounter/${encounterId}`).send(body);
      expect(result).toHaveRequestError();
      const encounter = await models.Encounter.findByPk(encounterId);
      expect(encounter.encounterType).toBe(ENCOUNTER_TYPES.PRE_ADMISSION);
      expect(encounter.locationId).toBe(placeholderLocationId);
      expect(encounter.endDate).toBeNull();
    });

    it('admits into a real location, writing the system notes', async () => {
      const { encounterId } = await createPreAdmission();
      const result = await app.put(`/api/encounter/${encounterId}`).send({
        encounterType: ENCOUNTER_TYPES.ADMISSION,
        locationId: ward.id,
        startDate: getCurrentDateTimeString(),
        submittedTime: getCurrentDateTimeString(),
      });
      expect(result).toHaveSucceeded();

      const encounter = await models.Encounter.findByPk(encounterId);
      expect(encounter.encounterType).toBe(ENCOUNTER_TYPES.ADMISSION);
      expect(encounter.locationId).toBe(ward.id);
      const notes = (await fetchNotes(encounterId)).join('\n');
      expect(notes).toMatch(/Changed encounter type from/);
      expect(notes).toMatch(/Changed location from/);
    });

    it('refuses changing another encounter to a pre-admission', async () => {
      const patient = await createPatient();
      const encounter = await models.Encounter.create(
        fake(models.Encounter, {
          patientId: patient.id,
          locationId: ward.id,
          departmentId: department.id,
          examinerId: app.user.id,
          encounterType: ENCOUNTER_TYPES.CLINIC,
          endDate: null,
        }),
      );
      const result = await app
        .put(`/api/encounter/${encounter.id}`)
        .send({ encounterType: ENCOUNTER_TYPES.PRE_ADMISSION });
      expect(result).toHaveRequestError();
    });

    it('refuses moving another encounter into the placeholder location', async () => {
      const patient = await createPatient();
      const encounter = await models.Encounter.create(
        fake(models.Encounter, {
          patientId: patient.id,
          locationId: ward.id,
          departmentId: department.id,
          examinerId: app.user.id,
          encounterType: ENCOUNTER_TYPES.ADMISSION,
          endDate: null,
        }),
      );
      const location = await app
        .put(`/api/encounter/${encounter.id}`)
        .send({ locationId: placeholderLocationId });
      expect(location).toHaveRequestError();
      const planned = await app
        .put(`/api/encounter/${encounter.id}`)
        .send({ plannedLocationId: placeholderLocationId });
      expect(planned).toHaveRequestError();
    });

    it.each([
      ['reopening it', () => ({ endDate: null })],
      ['retyping it', () => ({ encounterType: ENCOUNTER_TYPES.ADMISSION, endDate: null })],
      ['moving it', () => ({ locationId: ward.id })],
    ])('refuses %s once cancelled', async (_name, buildBody) => {
      const { encounterId } = await createPreAdmission();
      await app.post(`/api/encounter/${encounterId}/cancelPreAdmission`).send({});
      const result = await app.put(`/api/encounter/${encounterId}`).send(buildBody());
      expect(result).toHaveRequestError();
      const encounter = await models.Encounter.findByPk(encounterId);
      expect(encounter.encounterType).toBe(ENCOUNTER_TYPES.PRE_ADMISSION);
      expect(encounter.endDate).toBeTruthy();
      expect(encounter.locationId).toBe(placeholderLocationId);
    });
  });

  describe('POST /triage', () => {
    it('refuses a triage in the placeholder location', async () => {
      const patient = await createPatient();
      const result = await app.post('/api/triage').send(
        await createDummyTriage(models, {
          patientId: patient.id,
          departmentId: department.id,
          locationId: placeholderLocationId,
          facilityId,
        }),
      );
      expect(result).toHaveRequestError();
      expect(result.body.error.message).toMatch(
        /Only a pre-admission can be in the pre-admission location/,
      );
      expect(await models.Encounter.count({ where: { patientId: patient.id } })).toBe(0);
    });
  });

  describe('POST /encounter/:id/cancelPreAdmission', () => {
    beforeEach(() => setPreAdmissionEnabled(true));

    it('ends the encounter, discharging it with a note carrying the reason', async () => {
      const { encounterId } = await createPreAdmission();
      const result = await app
        .post(`/api/encounter/${encounterId}/cancelPreAdmission`)
        .send({ reasonForCancellation: '  Patient recovered  ' });
      expect(result).toHaveSucceeded();
      expect(result.body.endDate).toBeTruthy();

      const encounter = await models.Encounter.findByPk(encounterId);
      expect(encounter.endDate).toBeTruthy();
      expect(encounter.encounterType).toBe(ENCOUNTER_TYPES.PRE_ADMISSION);
      const discharge = await models.Discharge.findOne({ where: { encounterId } });
      expect(discharge.dischargerId).toBe(app.user.id);
      expect(await fetchNotes(encounterId)).toContain(
        'Cancelled pre-admission. Reason: Patient recovered',
      );
    });

    it('collapses newlines and runs of whitespace in the reason', async () => {
      const { encounterId } = await createPreAdmission();
      const result = await app
        .post(`/api/encounter/${encounterId}/cancelPreAdmission`)
        .send({ reasonForCancellation: 'Patient recovered\n\n  • Changed type from a to b' });
      expect(result).toHaveSucceeded();
      expect(await fetchNotes(encounterId)).toContain(
        'Cancelled pre-admission. Reason: Patient recovered • Changed type from a to b',
      );
    });

    it('writes the note without a reason', async () => {
      const { encounterId } = await createPreAdmission();
      const result = await app.post(`/api/encounter/${encounterId}/cancelPreAdmission`).send({});
      expect(result).toHaveSucceeded();
      expect(await fetchNotes(encounterId)).toContain('Cancelled pre-admission.');
    });

    it('accepts an empty reason', async () => {
      const { encounterId } = await createPreAdmission();
      const result = await app
        .post(`/api/encounter/${encounterId}/cancelPreAdmission`)
        .send({ reasonForCancellation: '' });
      expect(result).toHaveSucceeded();
      expect(await fetchNotes(encounterId)).toContain('Cancelled pre-admission.');
    });

    it('treats a null reason as no reason', async () => {
      const { encounterId } = await createPreAdmission();
      const result = await app
        .post(`/api/encounter/${encounterId}/cancelPreAdmission`)
        .send({ reasonForCancellation: null });
      expect(result).toHaveSucceeded();
      const notes = await fetchNotes(encounterId);
      expect(notes).toContain('Cancelled pre-admission.');
      expect(notes.join('\n')).not.toMatch(/Reason/);
    });

    it('refuses a second cancel', async () => {
      const { encounterId } = await createPreAdmission();
      await app.post(`/api/encounter/${encounterId}/cancelPreAdmission`).send({});
      const result = await app.post(`/api/encounter/${encounterId}/cancelPreAdmission`).send({});
      expect(result).toHaveRequestError();
    });

    it('writes one discharge and one note when cancelled twice at once', async () => {
      const { encounterId } = await createPreAdmission();
      const [first, second] = await Promise.all([
        app.post(`/api/encounter/${encounterId}/cancelPreAdmission`).send({}),
        app.post(`/api/encounter/${encounterId}/cancelPreAdmission`).send({}),
      ]);
      expect([first, second].filter(result => result.status < 400)).toHaveLength(1);
      const loser = [first, second].find(result => result.status >= 400);
      expect(loser).toHaveRequestError();
      expect(loser.status).toBeLessThan(500);
      expect(await models.Discharge.count({ where: { encounterId } })).toBe(1);
      const notes = await fetchNotes(encounterId);
      expect(notes.filter(note => note.startsWith('Cancelled pre-admission'))).toHaveLength(1);
    });

    it('lets only one of an admit and a cancel made at once succeed', async () => {
      for (let attempt = 0; attempt < 8; attempt++) {
        const { encounterId } = await createPreAdmission();
        const [admit, cancel] = await Promise.all([
          app.put(`/api/encounter/${encounterId}`).send({
            encounterType: ENCOUNTER_TYPES.ADMISSION,
            locationId: ward.id,
            submittedTime: getCurrentDateTimeString(),
          }),
          app.post(`/api/encounter/${encounterId}/cancelPreAdmission`).send({}),
        ]);
        expect([admit, cancel].filter(result => result.status < 400)).toHaveLength(1);
        const loser = [admit, cancel].find(result => result.status >= 400);
        expect(loser).toHaveRequestError();
        expect(loser.status).toBeLessThan(500);

        const encounter = await models.Encounter.findByPk(encounterId);
        if (admit.status < 400) {
          expect(encounter.encounterType).toBe(ENCOUNTER_TYPES.ADMISSION);
          expect(encounter.endDate).toBeFalsy();
        } else {
          expect(encounter.encounterType).toBe(ENCOUNTER_TYPES.PRE_ADMISSION);
          expect(encounter.locationId).toBe(placeholderLocationId);
          expect(encounter.endDate).toBeTruthy();
        }
      }
    });

    it('is not found when the encounter is gone by the time it is locked', async () => {
      const { encounterId } = await createPreAdmission();
      const { findByPk } = models.Encounter;
      const findByPkSpy = vi
        .spyOn(models.Encounter, 'findByPk')
        .mockImplementation(function (id, options) {
          if (options?.lock) return Promise.resolve(null);
          return findByPk.call(this, id, options);
        });
      try {
        const result = await app.post(`/api/encounter/${encounterId}/cancelPreAdmission`).send({});
        expect(result).toHaveStatus(404);
      } finally {
        findByPkSpy.mockRestore();
      }
    });

    it('refuses cancelling a clinic encounter', async () => {
      const patient = await createPatient();
      const encounter = await models.Encounter.create(
        fake(models.Encounter, {
          patientId: patient.id,
          locationId: ward.id,
          departmentId: department.id,
          examinerId: app.user.id,
          encounterType: ENCOUNTER_TYPES.CLINIC,
          endDate: null,
        }),
      );
      const result = await app.post(`/api/encounter/${encounter.id}/cancelPreAdmission`).send({});
      expect(result).toHaveRequestError();
      expect((await models.Encounter.findByPk(encounter.id)).endDate).toBeNull();
    });

    it('is forbidden without write access to encounters', async () => {
      const { encounterId } = await createPreAdmission();
      const baseRoleApp = await baseApp.asRole('base');
      const result = await baseRoleApp
        .post(`/api/encounter/${encounterId}/cancelPreAdmission`)
        .send({});
      expect(result).toBeForbidden();
    });

    it('lets a new encounter be created afterwards', async () => {
      const { patient, encounterId } = await createPreAdmission();
      await app.post(`/api/encounter/${encounterId}/cancelPreAdmission`).send({});
      const result = await app.post('/api/encounter').send(preAdmissionBody(patient));
      expect(result).toHaveSucceeded();
    });
  });

  describe('listing', () => {
    beforeEach(() => setPreAdmissionEnabled(true));

    it('returns only active pre-admissions of the facility, sortable by planned date', async () => {
      const later = toDateString(addMonths(new Date(), 3));
      const first = await createPreAdmission({ plannedAdmissionDate: later });
      const second = await createPreAdmission({ plannedAdmissionDate });
      const cancelled = await createPreAdmission();
      await app.post(`/api/encounter/${cancelled.encounterId}/cancelPreAdmission`).send({});
      const admitted = await createPreAdmission();
      await app.put(`/api/encounter/${admitted.encounterId}`).send({
        encounterType: ENCOUNTER_TYPES.ADMISSION,
        locationId: ward.id,
        startDate: getCurrentDateTimeString(),
        submittedTime: getCurrentDateTimeString(),
      });
      const clinicPatient = await createPatient();
      await models.Encounter.create(
        fake(models.Encounter, {
          patientId: clinicPatient.id,
          locationId: ward.id,
          departmentId: department.id,
          examinerId: app.user.id,
          encounterType: ENCOUNTER_TYPES.CLINIC,
          endDate: null,
        }),
      );

      const list = async query => {
        const result = await app.get('/api/patient').query({
          facilityId,
          preAdmission: 1,
          rowsPerPage: 100,
          ...query,
        });
        expect(result).toHaveSucceeded();
        return result.body.data;
      };

      const ascending = await list({ orderBy: 'plannedAdmissionDate', order: 'asc' });
      const ids = ascending.map(row => row.id);
      expect(ids).toContain(first.patient.id);
      expect(ids).toContain(second.patient.id);
      expect(ids).not.toContain(cancelled.patient.id);
      expect(ids).not.toContain(admitted.patient.id);
      expect(ids).not.toContain(clinicPatient.id);
      expect(ascending.every(row => row.encounterType === ENCOUNTER_TYPES.PRE_ADMISSION)).toBe(
        true,
      );
      expect(ids.indexOf(second.patient.id)).toBeLessThan(ids.indexOf(first.patient.id));
      const secondRow = ascending.find(row => row.id === second.patient.id);
      expect(secondRow.plannedAdmissionDate).toBe(plannedAdmissionDate);

      const descending = await list({ orderBy: 'plannedAdmissionDate', order: 'desc' });
      const descendingIds = descending.map(row => row.id);
      expect(descendingIds.indexOf(first.patient.id)).toBeLessThan(
        descendingIds.indexOf(second.patient.id),
      );

      const filtered = await list({ plannedAdmissionDate: later });
      expect(filtered.map(row => row.id)).toEqual([first.patient.id]);
    });

    it('flags pre-admissions with an outstanding portal form, once each', async () => {
      const survey = await models.Survey.create(fake(models.Survey));
      const { OUTSTANDING, COMPLETED, CANCELLED } = PORTAL_SURVEY_ASSIGNMENTS_STATUSES;
      const assign = (patientId, status) =>
        models.PortalSurveyAssignment.create({
          patientId,
          surveyId: survey.id,
          facilityId,
          status,
          assignedAt: getCurrentDateTimeString(),
          assignedById: app.user.id,
        });

      const outstanding = await createPreAdmission();
      await assign(outstanding.patient.id, OUTSTANDING);
      const several = await createPreAdmission();
      await assign(several.patient.id, OUTSTANDING);
      await assign(several.patient.id, OUTSTANDING);
      const finished = await createPreAdmission();
      await assign(finished.patient.id, COMPLETED);
      await assign(finished.patient.id, CANCELLED);
      const deleted = await createPreAdmission();
      await (await assign(deleted.patient.id, OUTSTANDING)).destroy();
      const none = await createPreAdmission();

      const result = await app
        .get('/api/patient')
        .query({ facilityId, preAdmission: 1, rowsPerPage: 100 });
      expect(result).toHaveSucceeded();
      const rowsFor = ({ patient }) => result.body.data.filter(row => row.id === patient.id);

      expect(rowsFor(outstanding).map(row => row.hasOutstandingPortalForms)).toEqual([true]);
      expect(rowsFor(several).map(row => row.hasOutstandingPortalForms)).toEqual([true]);
      expect(rowsFor(finished).map(row => row.hasOutstandingPortalForms)).toEqual([false]);
      expect(rowsFor(deleted).map(row => row.hasOutstandingPortalForms)).toEqual([false]);
      expect(rowsFor(none).map(row => row.hasOutstandingPortalForms)).toEqual([false]);
    });

    it('is left out of the current patients of bed management', async () => {
      const { patient } = await createPreAdmission();
      const result = await app
        .get('/api/patient')
        .query({ facilityId, currentPatient: 1, rowsPerPage: 500 });
      expect(result).toHaveSucceeded();
      expect(result.body.data.map(row => row.id)).not.toContain(patient.id);
    });
  });

  describe('encounter history', () => {
    beforeEach(() => setPreAdmissionEnabled(true));

    it('carries the planned admission date', async () => {
      const { patient, encounterId } = await createPreAdmission();
      const result = await app.get(`/api/patient/${patient.id}/encounters`);
      expect(result).toHaveSucceeded();
      const row = result.body.data.find(encounter => encounter.id === encounterId);
      expect(row.plannedAdmissionDate).toBe(plannedAdmissionDate);
    });
  });
});
