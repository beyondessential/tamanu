import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, test } from 'vitest';
import { addHours, formatISO9075, sub, subWeeks } from 'date-fns';
import config from 'config';
import { Chance } from 'chance';

import { createDummyEncounter, createDummyPatient } from '@tamanu/database/demoData/patients';
import {
  DOCUMENT_SOURCES,
  EncounterChangeType,
  IMAGING_REQUEST_STATUS_TYPES,
  NOTE_RECORD_TYPES,
  NOTE_TYPES,
  VITALS_DATA_ELEMENT_IDS,
  ENCOUNTER_TYPES,
  SURVEY_TYPES,
  SYNDROMIC_SURVEILLANCE_SURVEY_ID,
  VISIBILITY_STATUSES,
} from '@tamanu/constants';
import { setupSurveyFromObject } from '@tamanu/database/demoData/surveys';
import { fake, fakeUser } from '@tamanu/fake-data/fake';
import { getCurrentDateTimeString, toDateTimeString } from '@tamanu/utils/dateTime';
import { disableHardcodedPermissionsForSuite } from '@tamanu/shared/test-helpers';
import { selectFacilityIds } from '@tamanu/utils/selectFacilityIds';

import { uploadAttachment } from '../../app/utils/uploadAttachment';
import { createTestContext } from '../utilities';
import {
  setupSurvey,
  setupSyndromicSurveillanceSurvey,
  SYNDROMIC_SURVEILLANCE_TEST_DATA_ELEMENT_ID,
} from '../setupSurvey';

const chance = new Chance();

describe('Encounter', () => {
  const [facilityId] = selectFacilityIds(config);
  let patient = null;
  let user = null;
  let app = null;
  let baseApp = null;
  let models = null;
  let ctx;

  beforeAll(async () => {
    ctx = await createTestContext();
    baseApp = ctx.baseApp;
    models = ctx.models;
    patient = await models.Patient.create(await createDummyPatient(models));
    user = await models.User.create({ ...fakeUser(), role: 'practitioner' });
    app = await baseApp.asUser(user);
  });
  afterAll(() => ctx.close());

  it('should reject reading an encounter with insufficient permissions', async () => {
    const noPermsApp = await baseApp.asRole('base');
    const encounter = await models.Encounter.create({
      ...(await createDummyEncounter(models)),
      patientId: patient.id,
    });

    const result = await noPermsApp.get(`/api/encounter/${encounter.id}`);
    expect(result).toBeForbidden();
  });

  test.todo('should create an access record');

  it('should get an encounter', async () => {
    const v = await models.Encounter.create({
      ...(await createDummyEncounter(models)),
      patientId: patient.id,
    });
    const result = await app.get(`/api/encounter/${v.id}`);
    expect(result).toHaveSucceeded();
    expect(result.body.id).toEqual(v.id);
    expect(result.body.patientId).toEqual(patient.id);
  });

  it('should get a list of encounters for a patient', async () => {
    const v = await models.Encounter.create({
      ...(await createDummyEncounter(models)),
      patientId: patient.id,
    });
    const c = await models.Encounter.create({
      ...(await createDummyEncounter(models, { current: true })),
      patientId: patient.id,
    });

    const result = await app.get(`/api/patient/${patient.id}/encounters`);
    expect(result).toHaveSucceeded();
    expect(result.body.count).toBeGreaterThan(0);
    expect(result.body.data.some(x => x.id === v.id)).toEqual(true);
    expect(result.body.data.some(x => x.id === c.id)).toEqual(true);

    expect(result.body.data.find(x => x.id === v.id)).toMatchObject({
      id: v.id,
      endDate: expect.any(String),
    });
    expect(result.body.data.find(x => x.id === c.id)).toMatchObject({
      id: c.id,
    });
    expect(result.body.data.find(x => x.id === c.id)).not.toHaveProperty('endDate');
  });

  it('should fail to get an encounter that does not exist', async () => {
    const result = await app.get('/api/encounter/nonexistent');
    expect(result).toHaveRequestError();
  });

  it('should get a discharge', async () => {
    const encounter = await models.Encounter.create({
      ...(await createDummyEncounter(models)),
      patientId: patient.id,
    });
    const { id: dischargeId } = await models.Discharge.create({
      encounterId: encounter.id,
      dischargerId: app.user.id,
    });

    const result = await app.get(`/api/encounter/${encounter.id}/discharge`);

    expect(result).toHaveSucceeded();
    expect(result.body).toMatchObject({
      id: dischargeId,
      encounterId: encounter.id,
      dischargerId: app.user.id,
      discharger: {
        id: app.user.id,
      },
    });
  });

  it('should get a list of notes and pin treatment plan notes to the top', async () => {
    const encounter = await models.Encounter.create({
      ...(await createDummyEncounter(models)),
      patientId: patient.id,
    });
    const otherEncounter = await models.Encounter.create({
      ...(await createDummyEncounter(models)),
      patientId: patient.id,
    });
    await Promise.all([
      models.Note.createForRecord(
        encounter.id,
        'Encounter',
        NOTE_TYPES.AREA_TO_BE_IMAGED,
        'Test 1',
      ),
      models.Note.createForRecord(encounter.id, 'Encounter', NOTE_TYPES.TREATMENT_PLAN, 'Test 2'),
      models.Note.createForRecord(encounter.id, 'Encounter', NOTE_TYPES.OTHER, 'Test 3'),
      models.Note.createForRecord(
        otherEncounter.id,
        'Encounter',
        NOTE_TYPES.TREATMENT_PLAN,
        'Fail',
      ),
    ]);

    const result = await app.get(`/api/encounter/${encounter.id}/notes`);
    expect(result).toHaveSucceeded();
    expect(result.body.count).toEqual(3);
    expect(result.body.data.every(x => x.content.match(/^Test \d$/))).toEqual(true);
    expect(result.body.data[0].noteTypeId).toEqual(NOTE_TYPES.TREATMENT_PLAN);
  });

  it('should get a list of notes filtered by noteTypeId', async () => {
    const encounter = await models.Encounter.create({
      ...(await createDummyEncounter(models)),
      patientId: patient.id,
    });

    await Promise.all([
      models.Note.createForRecord(encounter.id, 'Encounter', NOTE_TYPES.TREATMENT_PLAN, 'Test 4'),
      models.Note.createForRecord(encounter.id, 'Encounter', NOTE_TYPES.TREATMENT_PLAN, 'Test 5'),
      models.Note.createForRecord(encounter.id, 'Encounter', NOTE_TYPES.OTHER, 'Test 6'),
    ]);

    const result = await app.get(
      `/api/encounter/${encounter.id}/notes?noteTypeId=${NOTE_TYPES.TREATMENT_PLAN}`,
    );
    expect(result).toHaveSucceeded();
    expect(result.body.count).toEqual(2);
    expect(result.body.data.every(x => x.noteTypeId === NOTE_TYPES.TREATMENT_PLAN)).toEqual(true);
  });

  it('should get a list of changelog notes of a root note ordered DESC', async () => {
    const encounter = await models.Encounter.create({
      ...(await createDummyEncounter(models)),
      patientId: patient.id,
    });

    const rootNote = await models.Note.create(
      fake(models.Note, {
        recordId: encounter.id,
        recordType: NOTE_RECORD_TYPES.ENCOUNTER,
        content: 'Root note',
        authorId: app.user.id,
        date: toDateTimeString(sub(new Date(), { days: 8 })),
      }),
    );
    const changelog1 = await models.Note.create(
      fake(models.Note, {
        recordId: encounter.id,
        recordType: NOTE_RECORD_TYPES.ENCOUNTER,
        content: 'Changelog1',
        authorId: app.user.id,
        date: toDateTimeString(sub(new Date(), { days: 6 })),
        revisedById: rootNote.id,
      }),
    );
    const changelog2 = await models.Note.create(
      fake(models.Note, {
        recordId: encounter.id,
        recordType: NOTE_RECORD_TYPES.ENCOUNTER,
        content: 'Changelog2',
        authorId: app.user.id,
        date: toDateTimeString(sub(new Date(), { days: 4 })),
        revisedById: rootNote.id,
      }),
    );

    const changelog3 = await models.Note.create(
      fake(models.Note, {
        recordId: encounter.id,
        recordType: NOTE_RECORD_TYPES.ENCOUNTER,
        content: 'Changelog3',
        authorId: app.user.id,
        date: toDateTimeString(sub(new Date(), { days: 2 })),
        revisedById: rootNote.id,
      }),
    );

    const result = await app.get(`/api/encounter/${encounter.id}/notes/${rootNote.id}/changelogs`);
    expect(result).toHaveSucceeded();
    expect(result.body.count).toEqual(4);
    expect(result.body.data[0]).toMatchObject({
      recordId: changelog3.recordId,
      recordType: NOTE_RECORD_TYPES.ENCOUNTER,
      content: changelog3.content,
      authorId: changelog3.authorId,
      date: changelog3.date,
      revisedById: rootNote.id,
    });
    expect(result.body.data[1]).toMatchObject({
      recordId: changelog2.recordId,
      recordType: NOTE_RECORD_TYPES.ENCOUNTER,
      content: changelog2.content,
      authorId: changelog2.authorId,
      date: changelog2.date,
      revisedById: rootNote.id,
    });
    expect(result.body.data[2]).toMatchObject({
      recordId: changelog1.recordId,
      recordType: NOTE_RECORD_TYPES.ENCOUNTER,
      content: changelog1.content,
      authorId: changelog1.authorId,
      date: changelog1.date,
      revisedById: rootNote.id,
    });
  });

  test.todo('should get a list of procedures');
  test.todo('should get a list of prescriptions');

  it('should get a list of all documents from an encounter', async () => {
    const encounter = await models.Encounter.create({
      ...(await createDummyEncounter(models)),
      patientId: patient.id,
    });
    const otherEncounter = await models.Encounter.create({
      ...(await createDummyEncounter(models)),
      patientId: patient.id,
    });
    // Create four document metadata objects: two from requested encounter,
    // one from a different encounter, one from the same patient.
    const metadataOne = {
      name: 'one',
      type: 'application/pdf',
      attachmentId: 'fake-id-1',
      encounterId: encounter.id,
    };
    const metadataTwo = {
      name: 'two',
      type: 'application/pdf',
      attachmentId: 'fake-id-2',
      encounterId: encounter.id,
    };
    const metadataThree = {
      name: 'three',
      type: 'application/pdf',
      attachmentId: 'fake-id-3',
      encounterId: otherEncounter.id,
    };
    const metadataFour = {
      name: 'four',
      type: 'application/pdf',
      attachmentId: 'fake-id-4',
      patientId: patient.id,
    };

    await Promise.all([
      models.DocumentMetadata.create(metadataOne),
      models.DocumentMetadata.create(metadataTwo),
      models.DocumentMetadata.create(metadataThree),
      models.DocumentMetadata.create(metadataFour),
    ]);

    const result = await app.get(`/api/encounter/${encounter.id}/documentMetadata`);
    expect(result).toHaveSucceeded();
    expect(result.body).toMatchObject({
      count: 2,
      data: expect.any(Array),
    });
  });

  it('should get a sorted list of documents', async () => {
    const encounter = await models.Encounter.create({
      ...(await createDummyEncounter(models)),
      patientId: patient.id,
    });
    const metadataOne = await models.DocumentMetadata.create({
      name: 'A',
      type: 'application/pdf',
      attachmentId: 'fake-id-1',
      encounterId: encounter.id,
    });
    const metadataTwo = await models.DocumentMetadata.create({
      name: 'B',
      type: 'image/jpeg',
      attachmentId: 'fake-id-2',
      encounterId: encounter.id,
    });

    // Sort by name ASC/DESC (presumably sufficient to test only one field)
    const resultAsc = await app.get(
      `/api/encounter/${encounter.id}/documentMetadata?order=asc&orderBy=name`,
    );
    expect(resultAsc).toHaveSucceeded();
    expect(resultAsc.body.data[0].id).toBe(metadataOne.id);

    const resultDesc = await app.get(
      `/api/encounter/${encounter.id}/documentMetadata?order=desc&orderBy=name`,
    );
    expect(resultDesc).toHaveSucceeded();
    expect(resultDesc.body.data[0].id).toBe(metadataTwo.id);
  });

  it('should get a paginated list of documents', async () => {
    const encounter = await models.Encounter.create({
      ...(await createDummyEncounter(models)),
      patientId: patient.id,
    });

    const documents = [];
    for (let i = 0; i < 12; i++) {
      documents.push({
        name: String(i),
        type: 'application/pdf',
        attachmentId: `fake-id-${i}`,
        encounterId: encounter.id,
      });
    }
    await models.DocumentMetadata.bulkCreate(documents);
    const result = await app.get(
      `/api/encounter/${encounter.id}/documentMetadata?page=1&rowsPerPage=10&offset=5`,
    );
    expect(result).toHaveSucceeded();
    expect(result.body.data.length).toBe(7);
  });

  describe('discharge draft', () => {
    const createOpenEncounter = async () =>
      models.Encounter.create({
        ...(await createDummyEncounter(models)),
        patientId: patient.id,
        endDate: null,
      });

    it('returns no draft when the clinician has not saved one', async () => {
      const encounter = await createOpenEncounter();

      const result = await app.get(`/api/encounter/${encounter.id}/dischargeDraft`);
      expect(result).toHaveSucceeded();
      expect(result.body.draft).toBe(null);
    });

    it('saves a draft and reads it back', async () => {
      const encounter = await createOpenEncounter();
      const endDate = getCurrentDateTimeString();
      const disposition = await models.ReferenceData.create({
        ...fake(models.ReferenceData),
        type: 'dischargeDisposition',
      });
      const orderingClinician = await models.User.create({ ...fakeUser(), role: 'practitioner' });

      const expected = {
        endDate,
        dischargerId: user.id,
        dispositionId: disposition.id,
        orderingClinicianId: orderingClinician.id,
        note: 'plan so far',
        seededNoteIds: ['note-a', 'note-b'],
      };

      const saved = await app.put(`/api/encounter/${encounter.id}/dischargeDraft`).send(expected);
      expect(saved).toHaveSucceeded();
      // The save response is the serialised draft too, so assert it rather than only the read-back.
      expect(saved.body.draft).toMatchObject(expected);

      const result = await app.get(`/api/encounter/${encounter.id}/dischargeDraft`);
      expect(result).toHaveSucceeded();
      expect(result.body.draft).toMatchObject(expected);
    });

    it('accepts number fields the clinician has emptied', async () => {
      const encounter = await createOpenEncounter();
      const medication = await models.ReferenceData.create({
        ...fake(models.ReferenceData),
        type: 'drug',
      });
      const prescription = await models.Prescription.create({
        ...fake(models.Prescription),
        medicationId: medication.id,
      });

      // A part-finished discharge is the normal case for a draft, and an emptied number input
      // sends '' rather than null. The integer columns must not see it.
      const saved = await app.put(`/api/encounter/${encounter.id}/dischargeDraft`).send({
        medications: [
          { prescriptionId: prescription.id, quantity: '', repeats: '', sendToPharmacy: false },
        ],
      });
      expect(saved).toHaveSucceeded();
      expect(saved.body.draft.medications).toEqual([
        { prescriptionId: prescription.id, quantity: null, repeats: null, sendToPharmacy: false },
      ]);
    });

    it('reports an unresolvable id as a client error rather than failing', async () => {
      const encounter = await createOpenEncounter();

      const badPrescription = await app.put(`/api/encounter/${encounter.id}/dischargeDraft`).send({
        medications: [{ prescriptionId: 'not-a-real-prescription', sendToPharmacy: false }],
      });
      expect(badPrescription).toHaveRequestError();

      const badClinician = await app
        .put(`/api/encounter/${encounter.id}/dischargeDraft`)
        .send({ dischargerId: 'not-a-real-user' });
      expect(badClinician).toHaveRequestError();

      const missingPrescription = await app
        .put(`/api/encounter/${encounter.id}/dischargeDraft`)
        .send({ medications: [{ quantity: 1, sendToPharmacy: true }] });
      expect(missingPrescription).toHaveRequestError();
    });

    it('survives two saves racing from the same clinician', async () => {
      const encounter = await createOpenEncounter();

      // A double-clicked Save & exit: both requests miss any prior draft, and the pair is unique
      // per encounter and clinician, so a plain find-then-create would fail the second insert.
      const results = await Promise.all([
        app.put(`/api/encounter/${encounter.id}/dischargeDraft`).send({ note: 'first' }),
        app.put(`/api/encounter/${encounter.id}/dischargeDraft`).send({ note: 'second' }),
      ]);
      results.forEach(result => expect(result).toHaveSucceeded());

      const drafts = await models.EncounterDischargeDraft.findAll({
        where: { encounterId: encounter.id },
      });
      expect(drafts).toHaveLength(1);
    });

    it('leaves a cleared clinician cleared rather than refilling it', async () => {
      const encounter = await createOpenEncounter();
      await app
        .put(`/api/encounter/${encounter.id}/dischargeDraft`)
        .send({ dischargerId: user.id, note: 'first pass' });

      // An emptied autocomplete sends '', which is not a key the column can hold.
      const cleared = await app
        .put(`/api/encounter/${encounter.id}/dischargeDraft`)
        .send({ dischargerId: '', note: 'second thoughts' });
      expect(cleared).toHaveSucceeded();

      const result = await app.get(`/api/encounter/${encounter.id}/dischargeDraft`);
      expect(result.body.draft.dischargerId).toBe(null);
    });

    it('clears drafts when the encounter itself is deleted', async () => {
      const encounter = await createOpenEncounter();
      await app.put(`/api/encounter/${encounter.id}/dischargeDraft`).send({ note: 'in progress' });

      const deleted = await app.delete(`/api/encounter/${encounter.id}`);
      expect(deleted).toHaveSucceeded();

      // Deleting an encounter soft-deletes it, so the foreign key cascade never runs and the
      // draft would otherwise outlive the encounter it belongs to.
      const drafts = await models.EncounterDischargeDraft.findAll({
        where: { encounterId: encounter.id },
      });
      expect(drafts).toHaveLength(0);
    });

    it('replaces the draft rather than accumulating one per save', async () => {
      const encounter = await createOpenEncounter();

      await app.put(`/api/encounter/${encounter.id}/dischargeDraft`).send({ note: 'first' });
      await app.put(`/api/encounter/${encounter.id}/dischargeDraft`).send({ note: 'second' });

      const drafts = await models.EncounterDischargeDraft.findAll({
        where: { encounterId: encounter.id },
      });
      expect(drafts).toHaveLength(1);
      expect(drafts[0].note).toEqual('second');
    });

    it('round-trips medication lines and replaces them wholesale', async () => {
      const encounter = await createOpenEncounter();
      const medication = await models.ReferenceData.create({
        ...fake(models.ReferenceData),
        type: 'drug',
      });
      const prescription = await models.Prescription.create({
        ...fake(models.Prescription),
        medicationId: medication.id,
      });

      await app.put(`/api/encounter/${encounter.id}/dischargeDraft`).send({
        medications: [
          { prescriptionId: prescription.id, quantity: 3, repeats: 2, sendToPharmacy: true },
        ],
      });

      const withLine = await app.get(`/api/encounter/${encounter.id}/dischargeDraft`);
      expect(withLine.body.draft.medications).toEqual([
        { prescriptionId: prescription.id, quantity: 3, repeats: 2, sendToPharmacy: true },
      ]);

      // A prescription the clinician has since dropped should not survive the next save.
      await app.put(`/api/encounter/${encounter.id}/dischargeDraft`).send({ medications: [] });
      const withoutLine = await app.get(`/api/encounter/${encounter.id}/dischargeDraft`);
      expect(withoutLine.body.draft.medications).toEqual([]);
    });

    it('does not show one clinician the draft of another', async () => {
      const encounter = await createOpenEncounter();
      const otherClinician = await models.User.create({ ...fakeUser(), role: 'practitioner' });
      const otherApp = await baseApp.asUser(otherClinician);

      await app.put(`/api/encounter/${encounter.id}/dischargeDraft`).send({ note: 'mine' });

      const result = await otherApp.get(`/api/encounter/${encounter.id}/dischargeDraft`);
      expect(result).toHaveSucceeded();
      expect(result.body.draft).toBe(null);
    });

    it('does not let one clinician overwrite the draft of another', async () => {
      const encounter = await createOpenEncounter();
      const otherClinician = await models.User.create({ ...fakeUser(), role: 'practitioner' });
      const otherApp = await baseApp.asUser(otherClinician);

      await app.put(`/api/encounter/${encounter.id}/dischargeDraft`).send({ note: 'mine' });
      await otherApp.put(`/api/encounter/${encounter.id}/dischargeDraft`).send({ note: 'theirs' });

      const mine = await app.get(`/api/encounter/${encounter.id}/dischargeDraft`);
      expect(mine.body.draft.note).toEqual('mine');
      const theirs = await otherApp.get(`/api/encounter/${encounter.id}/dischargeDraft`);
      expect(theirs.body.draft.note).toEqual('theirs');
    });

    it('ignores an attempt to write into another clinician draft by sending userId', async () => {
      const encounter = await createOpenEncounter();
      const otherClinician = await models.User.create({ ...fakeUser(), role: 'practitioner' });
      const otherApp = await baseApp.asUser(otherClinician);
      await otherApp.put(`/api/encounter/${encounter.id}/dischargeDraft`).send({ note: 'theirs' });

      await app
        .put(`/api/encounter/${encounter.id}/dischargeDraft`)
        .send({ note: 'hijacked', userId: otherClinician.id });

      const theirs = await otherApp.get(`/api/encounter/${encounter.id}/dischargeDraft`);
      expect(theirs.body.draft.note).toEqual('theirs');
      const mine = await app.get(`/api/encounter/${encounter.id}/dischargeDraft`);
      expect(mine.body.draft.note).toEqual('hijacked');
    });

    it('discards only the requesting clinician own draft', async () => {
      const encounter = await createOpenEncounter();
      const otherClinician = await models.User.create({ ...fakeUser(), role: 'practitioner' });
      const otherApp = await baseApp.asUser(otherClinician);
      await app.put(`/api/encounter/${encounter.id}/dischargeDraft`).send({ note: 'mine' });
      await otherApp.put(`/api/encounter/${encounter.id}/dischargeDraft`).send({ note: 'theirs' });

      const result = await app.delete(`/api/encounter/${encounter.id}/dischargeDraft`);
      expect(result).toHaveSucceeded();

      const mine = await app.get(`/api/encounter/${encounter.id}/dischargeDraft`);
      expect(mine.body.draft).toBe(null);
      const theirs = await otherApp.get(`/api/encounter/${encounter.id}/dischargeDraft`);
      expect(theirs.body.draft.note).toEqual('theirs');
    });

    it('refuses to save a draft on an encounter that is already discharged', async () => {
      const encounter = await models.Encounter.create({
        ...(await createDummyEncounter(models)),
        patientId: patient.id,
        endDate: getCurrentDateTimeString(),
      });

      const result = await app
        .put(`/api/encounter/${encounter.id}/dischargeDraft`)
        .send({ note: 'too late' });
      expect(result).toHaveRequestError();
    });

    it('404s for an encounter that does not exist', async () => {
      const missing = '/api/encounter/not-a-real-encounter/dischargeDraft';

      expect(await app.get(missing)).toHaveStatus(404);
      expect(await app.put(missing).send({ note: 'nowhere' })).toHaveStatus(404);
      expect(await app.delete(missing)).toHaveStatus(404);
    });

    describe('permissions', () => {
      disableHardcodedPermissionsForSuite();

      // Opening the discharge form only needs write Encounter, so a clinician can reach the form
      // without being able to save a draft from it.
      const FORM_ONLY_PERMISSIONS = [
        ['read', 'Encounter'],
        ['write', 'Encounter'],
      ];

      it('rejects saving a draft without permission to write discharges', async () => {
        const encounter = await createOpenEncounter();
        const formOnlyApp = await baseApp.asNewRole(FORM_ONLY_PERMISSIONS);

        const result = await formOnlyApp
          .put(`/api/encounter/${encounter.id}/dischargeDraft`)
          .send({ note: 'not allowed' });
        expect(result).toBeForbidden();
      });

      it('still lets that clinician read and discard, so an edited form can be left', async () => {
        const encounter = await createOpenEncounter();
        const formOnlyApp = await baseApp.asNewRole(FORM_ONLY_PERMISSIONS);

        const read = await formOnlyApp.get(`/api/encounter/${encounter.id}/dischargeDraft`);
        expect(read).toHaveSucceeded();
        expect(read.body.draft).toBe(null);

        // Discarding is how a clinician gets out of a form they have edited. Gating it on the
        // same permission as saving would leave them unable to close one.
        const discarded = await formOnlyApp.delete(`/api/encounter/${encounter.id}/dischargeDraft`);
        expect(discarded).toHaveSucceeded();
      });

      it('rejects a draft read from a user who cannot read encounters', async () => {
        const encounter = await createOpenEncounter();
        const noPermsApp = await baseApp.asNewRole([]);

        const result = await noPermsApp.get(`/api/encounter/${encounter.id}/dischargeDraft`);
        expect(result).toBeForbidden();
      });

      it('rejects a save from a user who cannot read encounters', async () => {
        const encounter = await createOpenEncounter();
        const noPermsApp = await baseApp.asNewRole([]);

        const result = await noPermsApp
          .put(`/api/encounter/${encounter.id}/dischargeDraft`)
          .send({ note: 'not allowed' });
        expect(result).toBeForbidden();
      });

      it('rejects a discard from a user who cannot read encounters', async () => {
        const encounter = await createOpenEncounter();
        const noPermsApp = await baseApp.asNewRole([]);

        // Discarding is deliberately the weakest gate of the three, and it hard-deletes, so the
        // floor under it is worth holding in place.
        const result = await noPermsApp.delete(`/api/encounter/${encounter.id}/dischargeDraft`);
        expect(result).toBeForbidden();
      });
    });
  });

  describe('write', () => {
    it('should reject updating an encounter with insufficient permissions', async () => {
      const noPermsApp = await baseApp.asRole('base');
      const encounter = await models.Encounter.create({
        ...(await createDummyEncounter(models)),
        patientId: patient.id,
        reasonForEncounter: 'intact',
      });

      const result = await noPermsApp.put(`/api/encounter/${encounter.id}`).send({
        reasonForEncounter: 'forbidden',
      });
      expect(result).toBeForbidden();

      const after = await models.Encounter.findByPk(encounter.id);
      expect(after.reasonForEncounter).toEqual('intact');
    });

    it('should reject creating a new encounter with insufficient permissions', async () => {
      const noPermsApp = await baseApp.asRole('base');
      const result = await noPermsApp.post('/api/encounter').send({
        ...(await createDummyEncounter(models)),
        patientId: patient.id,
        reasonForEncounter: 'should-not-be-created',
      });
      expect(result).toBeForbidden();

      const encounters = await models.Encounter.findAll({
        where: {
          patientId: patient.id,
          reasonForEncounter: 'should-not-be-created',
        },
      });
      expect(encounters).toHaveLength(0);
    });

    describe('journey', () => {
      // NB:
      // triage happens in Triage.test.js

      it('should create a new encounter', async () => {
        const result = await app.post('/api/encounter').send({
          ...(await createDummyEncounter(models)),
          patientId: patient.id,
        });
        expect(result).toHaveSucceeded();
        expect(result.body.id).toBeTruthy();
        const encounter = await models.Encounter.findByPk(result.body.id);
        expect(encounter).toBeDefined();
        expect(encounter.patientId).toEqual(patient.id);
      });

      it('should record referralSourceId when create a new encounter', async () => {
        const referralSource = await models.ReferenceData.create({
          id: 'test-referral-source-id',
          type: 'referralSource',
          code: 'test-referral-source-id',
          name: 'Test referral source',
        });

        const result = await app.post('/api/encounter').send({
          ...(await createDummyEncounter(models)),
          patientId: patient.id,
          referralSourceId: referralSource.id,
        });
        expect(result).toHaveSucceeded();
        expect(result.body.id).toBeTruthy();
        const encounter = await models.Encounter.findByPk(result.body.id);
        expect(encounter).toBeDefined();
        expect(encounter.referralSourceId).toEqual(referralSource.id);
      });

      it('should update encounter details', async () => {
        const v = await models.Encounter.create({
          ...(await createDummyEncounter(models)),
          patientId: patient.id,
          reasonForEncounter: 'before',
        });

        const result = await app.put(`/api/encounter/${v.id}`).send({
          reasonForEncounter: 'after',
        });
        expect(result).toHaveSucceeded();

        const updated = await models.Encounter.findByPk(v.id);
        expect(updated.reasonForEncounter).toEqual('after');
      });

      it('should change encounter type and add a note', async () => {
        const v = await models.Encounter.create({
          ...(await createDummyEncounter(models)),
          patientId: patient.id,
          encounterType: 'triage',
        });

        const result = await app.put(`/api/encounter/${v.id}`).send({
          encounterType: 'admission',
        });
        expect(result).toHaveSucceeded();

        const notes = await v.getNotes();
        expect(notes).toHaveLength(1);
        expect(
          notes[0].content.includes('Triage') && notes[0].content.includes('Admission'),
        ).toEqual(true);
        expect(notes[0].authorId).toEqual(app.user.id);
      });

      it('should fail to change encounter type to an invalid type', async () => {
        const v = await models.Encounter.create({
          ...(await createDummyEncounter(models)),
          patientId: patient.id,
          encounterType: 'triage',
        });

        const result = await app.put(`/api/encounter/${v.id}`).send({
          encounterType: 'not-a-real-encounter-type',
        });
        expect(result).toHaveRequestError();

        const notes = await v.getNotes();
        expect(notes).toHaveLength(0);
      });

      it('should change encounter department and add a note', async () => {
        const departments = await models.Department.findAll({ limit: 2 });

        const v = await models.Encounter.create({
          ...(await createDummyEncounter(models)),
          patientId: patient.id,
          departmentId: departments[0].id,
        });

        const result = await app.put(`/api/encounter/${v.id}`).send({
          departmentId: departments[1].id,
        });
        expect(result).toHaveSucceeded();

        const notes = await v.getNotes();
        expect(notes).toHaveLength(1);
        expect(
          notes[0].content.includes(departments[0].name) &&
            notes[0].content.includes(departments[1].name),
        ).toEqual(true);
        expect(notes[0].authorId).toEqual(app.user.id);
      });

      it('should change encounter location and add a note', async () => {
        const [fromLocation, toLocation] = await models.Location.findAll({ limit: 2 });

        const v = await models.Encounter.create({
          ...(await createDummyEncounter(models)),
          patientId: patient.id,
          locationId: fromLocation.id,
        });

        const result = await app.put(`/api/encounter/${v.id}`).send({
          locationId: toLocation.id,
        });
        expect(result).toHaveSucceeded();

        const notes = await v.getNotes();
        expect(notes).toHaveLength(1);
        expect(
          notes[0].content.includes(fromLocation.name) &&
            notes[0].content.includes(toLocation.name),
        ).toEqual(true);
        expect(notes[0].authorId).toEqual(app.user.id);
      });

      it('should include comma separated location_group and location name in created note on updating encounter location', async () => {
        const facility = await models.Facility.create(fake(models.Facility));
        const locationGroup = await models.LocationGroup.create({
          ...fake(models.LocationGroup),
          facilityId: facility.id,
        });
        const locationGroup2 = await models.LocationGroup.create({
          ...fake(models.LocationGroup),
          facilityId: facility.id,
        });
        const location = await models.Location.create({
          ...fake(models.Location),
          locationGroupId: locationGroup.id,
          facilityId: facility.id,
        });
        const location2 = await models.Location.create({
          ...fake(models.Location),
          locationGroupId: locationGroup2.id,
          facilityId: facility.id,
        });
        const encounter = await models.Encounter.create({
          ...(await createDummyEncounter(models)),
          patientId: patient.id,
          locationId: location.id,
        });
        const result = await app.put(`/api/encounter/${encounter.id}`).send({
          locationId: location2.id,
        });

        const [notes] = await encounter.getNotes();

        expect(result).toHaveSucceeded();
        expect(notes.content).toEqual(
          `• Changed location from ‘${locationGroup.name}, ${location.name}’ to ‘${locationGroup2.name}, ${location2.name}’`,
        );
      });

      it('should change encounter clinician and add a note', async () => {
        const fromClinician = await models.User.create(fakeUser());
        const toClinician = await models.User.create(fakeUser());

        const existingEncounter = await models.Encounter.create({
          ...(await createDummyEncounter(models)),
          patientId: patient.id,
          examinerId: fromClinician.id,
        });

        const result = await app.put(`/api/encounter/${existingEncounter.id}`).send({
          examinerId: toClinician.id,
        });
        expect(result).toHaveSucceeded();

        const updatedEncounter = await models.Encounter.findOne({
          where: { id: existingEncounter.id },
        });
        expect(updatedEncounter.examinerId).toEqual(toClinician.id);

        const notes = await existingEncounter.getNotes();
        expect(notes).toHaveLength(1);
        expect(notes[0].content).toEqual(
          `• Changed supervising clinician from ‘${fromClinician.displayName}’ to ‘${toClinician.displayName}’`,
        );
        expect(notes[0].authorId).toEqual(app.user.id);
      });

      it('should format dates in change notes per the dateTimeLocale setting', async () => {
        await models.Setting.set('dateTimeLocale', 'en-US');
        try {
          const encounter = await models.Encounter.create({
            ...(await createDummyEncounter(models)),
            patientId: patient.id,
            encounterType: ENCOUNTER_TYPES.ADMISSION,
            startDate: '2024-04-12 15:30:00',
          });

          const result = await app.put(`/api/encounter/${encounter.id}`).send({
            startDate: '2024-05-06 09:00:00',
          });
          expect(result).toHaveSucceeded();

          const notes = await encounter.getNotes();
          expect(notes).toHaveLength(1);
          expect(notes[0].content).toEqual(
            '• Changed admission date & time from ‘04/12/2024 3:30pm’ to ‘05/06/2024 9:00am’',
          );
        } finally {
          // Global setting — remove so other suites sharing the test database
          // keep formatting with the runtime default locale.
          await models.Setting.destroy({ where: { key: 'dateTimeLocale' }, force: true });
        }
      });

      it('should discharge a patient', async () => {
        const v = await models.Encounter.create({
          ...(await createDummyEncounter(models)),
          patientId: patient.id,
          startDate: toDateTimeString(subWeeks(new Date(), 4)),
          endDate: null,
          reasonForEncounter: 'before',
        });
        const endDate = getCurrentDateTimeString();

        const result = await app.put(`/api/encounter/${v.id}`).send({
          endDate,
          discharge: {
            encounterId: v.id,
            dischargerId: app.user.id,
          },
        });
        expect(result).toHaveSucceeded();

        const updated = await models.Encounter.findByPk(v.id);
        expect(updated.endDate).toEqual(endDate);

        const discharges = await models.Discharge.findAll({
          where: { encounterId: v.id },
        });
        // Discharges have a 1-1 relationship with encounters
        expect(discharges).toHaveLength(1);
        expect(discharges[0]).toMatchObject({
          encounterId: v.id,
          dischargerId: app.user.id,
        });

        const notes = await v.getNotes();
        expect(notes).toHaveLength(1);
        expect(notes[0].content.includes('Patient discharged by')).toEqual(true);
        expect(notes[0].authorId).toEqual(app.user.id);
      });

      it('clears every discharge draft on the encounter when it is discharged', async () => {
        const v = await models.Encounter.create({
          ...(await createDummyEncounter(models)),
          patientId: patient.id,
          endDate: null,
        });
        const otherClinician = await models.User.create({ ...fakeUser(), role: 'practitioner' });
        const medication = await models.ReferenceData.create({
          ...fake(models.ReferenceData),
          type: 'drug',
        });
        const prescription = await models.Prescription.create({
          ...fake(models.Prescription),
          medicationId: medication.id,
        });
        const ownDraft = await models.EncounterDischargeDraft.create({
          encounterId: v.id,
          userId: user.id,
          note: 'mine',
        });
        await models.EncounterDischargeDraftMedication.create({
          dischargeDraftId: ownDraft.id,
          prescriptionId: prescription.id,
          quantity: 4,
        });
        await models.EncounterDischargeDraft.create({
          encounterId: v.id,
          userId: otherClinician.id,
          note: 'theirs',
        });

        const result = await app.put(`/api/encounter/${v.id}`).send({
          endDate: getCurrentDateTimeString(),
          discharge: { encounterId: v.id, dischargerId: app.user.id },
        });
        expect(result).toHaveSucceeded();

        const remaining = await models.EncounterDischargeDraft.findAll({
          where: { encounterId: v.id },
        });
        expect(remaining).toHaveLength(0);

        // The medication lines go with their draft rather than being orphaned by the cascade.
        const remainingLines = await models.EncounterDischargeDraftMedication.findAll({
          where: { dischargeDraftId: ownDraft.id },
        });
        expect(remainingLines).toHaveLength(0);
      });

      it('should not update encounter to an invalid location or add a note', async () => {
        const v = await models.Encounter.create({
          ...(await createDummyEncounter(models)),
          patientId: patient.id,
        });

        const result = await app.put(`/api/encounter/${v.id}`).send({
          locationId: 'invalid-location-id',
        });

        expect(result).toHaveRequestError();
      });

      it('should roll back a whole modification if part of it is invalid', async () => {
        // to test this, we're going to do a valid location change and an invalid encounter type update

        const [fromLocation, toLocation] = await models.Location.findAll({ limit: 2 });

        const v = await models.Encounter.create({
          ...(await createDummyEncounter(models)),
          encounterType: 'clinic',
          patientId: patient.id,
          locationId: fromLocation.id,
        });

        const result = await app.put(`/api/encounter/${v.id}`).send({
          locationId: toLocation.id,
          encounterType: 'not-a-real-encounter-type',
        });
        expect(result).toHaveRequestError();

        const updatedEncounter = await models.Encounter.findByPk(v.id);
        expect(updatedEncounter).toHaveProperty('encounterType', 'clinic');
        expect(updatedEncounter).toHaveProperty('locationId', fromLocation.id);

        const notes = await v.getNotes();
        expect(notes).toHaveLength(0);
      });

      test.todo('should not admit a patient who is already in an encounter');
      test.todo('should not admit a patient who is dead');
    });

    describe('referral linking', () => {
      it('should link a referral to the new encounter via completingEncounterId', async () => {
        const referralPatient = await models.Patient.create(await createDummyPatient(models));
        const initiatingEncounter = await models.Encounter.create({
          ...(await createDummyEncounter(models)),
          patientId: referralPatient.id,
        });
        const referral = await models.Referral.create({
          initiatingEncounterId: initiatingEncounter.id,
          status: 'pending',
        });

        const result = await app.post('/api/encounter').send({
          ...(await createDummyEncounter(models)),
          patientId: referralPatient.id,
          referralId: referral.id,
        });
        expect(result).toHaveSucceeded();
        expect(result.body.id).toBeTruthy();

        await referral.reload();
        expect(referral.completingEncounterId).toEqual(result.body.id);
      });

      it('should reject a referral whose patient differs from the new encounter', async () => {
        const patientA = await models.Patient.create(await createDummyPatient(models));
        const patientB = await models.Patient.create(await createDummyPatient(models));
        const otherPatientEncounter = await models.Encounter.create({
          ...(await createDummyEncounter(models)),
          patientId: patientB.id,
        });
        const referral = await models.Referral.create({
          initiatingEncounterId: otherPatientEncounter.id,
          status: 'pending',
        });

        const result = await app.post('/api/encounter').send({
          ...(await createDummyEncounter(models)),
          patientId: patientA.id,
          referralId: referral.id,
        });
        expect(result).toHaveRequestError();

        await referral.reload();
        expect(referral.completingEncounterId).toBeNull();
      });
    });

    describe('automatic invoice creation', () => {
      const excludedEncounterTypes = [ENCOUNTER_TYPES.SURVEY_RESPONSE, ENCOUNTER_TYPES.VACCINATION];
      // A pre-admission takes a different create body (a planned admission date), so it is
      // covered in PreAdmission.test.js rather than picked here
      const validEncounterTypes = Object.values(ENCOUNTER_TYPES).filter(
        type =>
          !excludedEncounterTypes.includes(type) && type !== ENCOUNTER_TYPES.PRE_ADMISSION,
      );

      beforeAll(async () => {
        await models.Setting.set('features.invoicing.enabled', true);
      });

      afterAll(async () => {
        await models.Setting.set('features.invoicing.enabled', false);
      });

      it('should not automatically create an invoice for a new encounter if invoicing is disabled', async () => {
        // Disable for this test
        await models.Setting.set('features.invoicing.enabled', false);
        const result = await app.post('/api/encounter').send({
          ...(await createDummyEncounter(models)),
          patientId: patient.id,
          facilityId,
        });
        expect(result).toHaveSucceeded();
        expect(result.body.id).toBeTruthy();
        const invoice = await models.Invoice.findOne({
          where: {
            encounterId: result.body.id,
          },
        });

        // Enable for the next test
        await models.Setting.set('features.invoicing.enabled', true);
        expect(invoice).toBeNull();
      });

      it('should not automatically create an invoice for a new encounter if encounter type is survey response or vaccination', async () => {
        const encounterType = chance.pickone(excludedEncounterTypes);
        const result = await app.post('/api/encounter').send({
          ...(await createDummyEncounter(models)),
          patientId: patient.id,
          encounterType,
          facilityId,
        });
        expect(result).toHaveSucceeded();
        expect(result.body.id).toBeTruthy();
        const invoice = await models.Invoice.findOne({
          where: {
            encounterId: result.body.id,
          },
        });
        expect(invoice).toBeNull();
      });

      it('should automatically create an invoice for a new encounter with a valid encounter type', async () => {
        const encounterType = chance.pickone(validEncounterTypes);
        const result = await app.post('/api/encounter').send({
          ...(await createDummyEncounter(models)),
          patientId: patient.id,
          encounterType,
          facilityId,
        });
        expect(result).toHaveSucceeded();
        expect(result.body.id).toBeTruthy();
        const invoice = await models.Invoice.findOne({
          where: {
            encounterId: result.body.id,
          },
        });
        expect(invoice).toBeTruthy();
        expect(invoice.encounterId).toEqual(result.body.id);
      });
    });

    describe('diagnoses', () => {
      let diagnosisEncounter = null;
      let testDiagnosis = null;

      beforeAll(async () => {
        diagnosisEncounter = await models.Encounter.create({
          ...(await createDummyEncounter(models)),
          patientId: patient.id,
          reasonForEncounter: 'diagnosis test',
        });

        testDiagnosis = await models.ReferenceData.create({
          type: 'diagnosis',
          name: 'Malady',
          code: 'malady',
        });
      });

      it('should record a diagnosis', async () => {
        const result = await app.post('/api/diagnosis').send({
          encounterId: diagnosisEncounter.id,
          diagnosisId: testDiagnosis.id,
        });
        expect(result).toHaveSucceeded();
        expect(result.body.date).toBeTruthy();
      });

      it('should get diagnoses for an encounter', async () => {
        const result = await app.get(`/api/encounter/${diagnosisEncounter.id}/diagnoses`);
        expect(result).toHaveSucceeded();
        const { body } = result;
        expect(body.count).toBeGreaterThan(0);
        expect(body.data[0].diagnosisId).toEqual(testDiagnosis.id);
      });

      it('should get diagnosis reference info when listing encounters', async () => {
        const result = await app.get(`/api/encounter/${diagnosisEncounter.id}/diagnoses`);
        expect(result).toHaveSucceeded();
        const { body } = result;
        expect(body.count).toBeGreaterThan(0);
        expect(body.data[0].diagnosis.name).toEqual('Malady');
        expect(body.data[0].diagnosis.code).toEqual('malady');
      });

      it('should default to sorting by primary first, then alphabetically by diagnosis', async () => {
        const sortEncounter = await models.Encounter.create({
          ...(await createDummyEncounter(models)),
          patientId: patient.id,
          reasonForEncounter: 'diagnosis sort test',
        });
        const [zebra, apple, mango] = await Promise.all(
          ['Zebra', 'Apple', 'Mango'].map(name =>
            models.ReferenceData.create({ type: 'diagnosis', name, code: name.toLowerCase() }),
          ),
        );

        await models.EncounterDiagnosis.create({
          encounterId: sortEncounter.id,
          diagnosisId: zebra.id,
          isPrimary: false,
        });
        await models.EncounterDiagnosis.create({
          encounterId: sortEncounter.id,
          diagnosisId: apple.id,
          isPrimary: false,
        });
        // Primary, but not alphabetically first, so it only leads if primary diagnoses come first.
        await models.EncounterDiagnosis.create({
          encounterId: sortEncounter.id,
          diagnosisId: mango.id,
          isPrimary: true,
        });

        const result = await app.get(`/api/encounter/${sortEncounter.id}/diagnoses`);
        expect(result).toHaveSucceeded();
        expect(result.body.data.map(d => d.diagnosis.name)).toEqual(['Mango', 'Apple', 'Zebra']);
      });

      it('should sort alphabetically by diagnosis regardless of primary status when requested', async () => {
        const nameSortEncounter = await models.Encounter.create({
          ...(await createDummyEncounter(models)),
          patientId: patient.id,
          reasonForEncounter: 'diagnosis name sort test',
        });
        const [bravo, alpha, charlie] = await Promise.all(
          ['Bravo', 'Alpha', 'Charlie'].map(name =>
            models.ReferenceData.create({ type: 'diagnosis', name, code: name.toLowerCase() }),
          ),
        );
        // Primary, but neither first nor last alphabetically, so it only leads if the requested
        // sort is ignored.
        await models.EncounterDiagnosis.bulkCreate([
          { encounterId: nameSortEncounter.id, diagnosisId: bravo.id, isPrimary: true },
          { encounterId: nameSortEncounter.id, diagnosisId: alpha.id, isPrimary: false },
          { encounterId: nameSortEncounter.id, diagnosisId: charlie.id, isPrimary: false },
        ]);

        const ascending = await app.get(
          `/api/encounter/${nameSortEncounter.id}/diagnoses?orderBy=Diagnosis.name&order=asc`,
        );
        const descending = await app.get(
          `/api/encounter/${nameSortEncounter.id}/diagnoses?orderBy=Diagnosis.name&order=desc`,
        );

        expect(ascending).toHaveSucceeded();
        expect(descending).toHaveSucceeded();
        expect(ascending.body.data.map(d => d.diagnosis.name)).toEqual([
          'Alpha',
          'Bravo',
          'Charlie',
        ]);
        expect(descending.body.data.map(d => d.diagnosis.name)).toEqual([
          'Charlie',
          'Bravo',
          'Alpha',
        ]);
      });

      it('should default to listing disproven diagnoses last, after primary/alphabetical ordering', async () => {
        const disprovenSortEncounter = await models.Encounter.create({
          ...(await createDummyEncounter(models)),
          patientId: patient.id,
          reasonForEncounter: 'diagnosis disproven sort test',
        });
        const [aardvark, disprovenZebra] = await Promise.all(
          ['Aardvark', 'Zebra'].map(name =>
            models.ReferenceData.create({ type: 'diagnosis', name, code: name.toLowerCase() }),
          ),
        );

        // Disproven, but alphabetically first: should still land after the confirmed diagnosis.
        await models.EncounterDiagnosis.create({
          encounterId: disprovenSortEncounter.id,
          diagnosisId: aardvark.id,
          isPrimary: true,
          certainty: 'disproven',
        });
        await models.EncounterDiagnosis.create({
          encounterId: disprovenSortEncounter.id,
          diagnosisId: disprovenZebra.id,
          isPrimary: false,
          certainty: 'confirmed',
        });

        const result = await app.get(`/api/encounter/${disprovenSortEncounter.id}/diagnoses`);
        expect(result).toHaveSucceeded();
        expect(result.body.data.map(d => d.diagnosis.name)).toEqual(['Zebra', 'Aardvark']);
      });

      it('should not include diagnoses recorded in error', async () => {
        const errorEncounter = await models.Encounter.create({
          ...(await createDummyEncounter(models)),
          patientId: patient.id,
          reasonForEncounter: 'diagnosis error test',
        });
        const [confirmedDiagnosis, erroredDiagnosis] = await Promise.all(
          ['Confirmed one', 'Errored one'].map(name =>
            models.ReferenceData.create({ type: 'diagnosis', name, code: name.toLowerCase() }),
          ),
        );

        await models.EncounterDiagnosis.create({
          encounterId: errorEncounter.id,
          diagnosisId: confirmedDiagnosis.id,
          certainty: 'confirmed',
        });
        await models.EncounterDiagnosis.create({
          encounterId: errorEncounter.id,
          diagnosisId: erroredDiagnosis.id,
          certainty: 'error',
        });

        const result = await app.get(`/api/encounter/${errorEncounter.id}/diagnoses`);
        expect(result).toHaveSucceeded();
        expect(result.body.count).toEqual(1);
        expect(result.body.data[0].diagnosis.name).toEqual('Confirmed one');
      });

      describe('with diagnoses that leave optional fields unset', () => {
        let unsetFieldsEncounter = null;

        beforeAll(async () => {
          unsetFieldsEncounter = await models.Encounter.create({
            ...(await createDummyEncounter(models)),
            patientId: patient.id,
            reasonForEncounter: 'diagnosis unset fields test',
          });
          const [primary, unsetPrimary, secondary, unsetCertainty] = await Promise.all(
            ['Primary', 'Middle unset primary', 'Secondary', 'Unset certainty'].map(name =>
              models.ReferenceData.create({
                type: 'diagnosis',
                name,
                code: name.toLowerCase().replaceAll(' ', '-'),
              }),
            ),
          );
          await models.EncounterDiagnosis.bulkCreate([
            { encounterId: unsetFieldsEncounter.id, diagnosisId: primary.id, isPrimary: true },
            { encounterId: unsetFieldsEncounter.id, diagnosisId: unsetPrimary.id, isPrimary: null },
            { encounterId: unsetFieldsEncounter.id, diagnosisId: secondary.id, isPrimary: false },
            {
              encounterId: unsetFieldsEncounter.id,
              diagnosisId: unsetCertainty.id,
              isPrimary: false,
              certainty: null,
            },
          ]);
        });

        it('includes a diagnosis without a certainty', async () => {
          const result = await app.get(`/api/encounter/${unsetFieldsEncounter.id}/diagnoses`);

          expect(result).toHaveSucceeded();
          expect(result.body.data.map(d => d.diagnosis.name)).toContain('Unset certainty');
        });

        it('sorts a diagnosis without isPrimary set among the secondary diagnoses', async () => {
          const defaultOrder = await app.get(`/api/encounter/${unsetFieldsEncounter.id}/diagnoses`);
          const primaryFirst = await app.get(
            `/api/encounter/${unsetFieldsEncounter.id}/diagnoses?orderBy=isPrimary&order=desc`,
          );
          const primaryLast = await app.get(
            `/api/encounter/${unsetFieldsEncounter.id}/diagnoses?orderBy=isPrimary&order=asc`,
          );

          const namesOf = result => result.body.data.map(d => d.diagnosis.name);
          const primaryThenAlphabetical = [
            'Primary',
            'Middle unset primary',
            'Secondary',
            'Unset certainty',
          ];
          expect(namesOf(defaultOrder)).toEqual(primaryThenAlphabetical);
          expect(namesOf(primaryFirst)).toEqual(primaryThenAlphabetical);
          expect(namesOf(primaryLast)).toEqual([
            'Middle unset primary',
            'Secondary',
            'Unset certainty',
            'Primary',
          ]);
        });

        it('counts every diagnosis while returning one page of them', async () => {
          const result = await app.get(
            `/api/encounter/${unsetFieldsEncounter.id}/diagnoses?rowsPerPage=2&page=1`,
          );

          expect(result).toHaveSucceeded();
          expect(result.body.count).toEqual(4);
          expect(result.body.data.map(d => d.diagnosis.name)).toEqual([
            'Secondary',
            'Unset certainty',
          ]);
        });
      });

      it('returns only the id and display name of the clinician who recorded each diagnosis', async () => {
        const clinicianEncounter = await models.Encounter.create({
          ...(await createDummyEncounter(models)),
          patientId: patient.id,
          reasonForEncounter: 'diagnosis clinician test',
        });
        await models.EncounterDiagnosis.create({
          encounterId: clinicianEncounter.id,
          diagnosisId: testDiagnosis.id,
          clinicianId: user.id,
        });

        const result = await app.get(`/api/encounter/${clinicianEncounter.id}/diagnoses`);

        expect(result).toHaveSucceeded();
        expect(result.body.data[0].clinician).toEqual({
          id: user.id,
          displayName: user.displayName,
        });
      });
    });

    describe('medication', () => {
      let medicationEncounter = null;
      let testMedication = null;

      beforeAll(async () => {
        medicationEncounter = await models.Encounter.create({
          ...(await createDummyEncounter(models, { current: true })),
          patientId: patient.id,
          reasonForEncounter: 'medication test',
        });

        testMedication = await models.ReferenceData.create({
          type: 'drug',
          name: 'Checkizol',
          code: 'check',
        });
      });

      it('should record a medication', async () => {
        const result = await app
          .post(`/api/medication/encounterPrescription/${medicationEncounter.id}`)
          .send({
            medicationId: testMedication.id,
            prescriberId: app.user.id,
            doseAmount: 1,
            dosingUnit: '%',
            dispensingUnit: '%',
            frequency: 'Immediately',
            route: 'dermal',
            date: '2025-01-01',
            startDate: getCurrentDateTimeString(),
          });
        expect(result).toHaveSucceeded();
        expect(result.body.date).toBeTruthy();
      });

      it('should create a medication set successfully', async () => {
        const secondMedication = await models.ReferenceData.create({
          type: 'drug',
          name: 'TestDrug2',
          code: 'test2',
        });

        const result = await app.post('/api/medication/medication-set').send({
          encounterId: medicationEncounter.id,
          medicationSet: [
            {
              medicationId: secondMedication.id,
              prescriberId: app.user.id,
              doseAmount: 2,
              dosingUnit: 'mg',
              dispensingUnit: 'mg',
              frequency: 'Immediately',
              route: 'oral',
              date: '2025-01-01',
              startDate: getCurrentDateTimeString(),
            },
          ],
        });
        expect(result).toHaveSucceeded();
        expect(result.body).toHaveLength(1);
        expect(result.body[0].medicationId).toEqual(secondMedication.id);
      });

      it('should import ongoing medications successfully', async () => {
        const ongoingPrescription1 = await models.Prescription.create({
          medicationId: testMedication.id,
          prescriberId: app.user.id,
          doseAmount: 1,
          dosingUnit: '%',
          dispensingUnit: '%',
          frequency: 'Immediately',
          route: 'dermal',
          date: '2025-01-01',
          startDate: getCurrentDateTimeString(),
          isOngoing: true,
        });

        const secondMedication = await models.ReferenceData.create({
          type: 'drug',
          name: 'TestDrug2',
          code: 'test2',
        });

        const ongoingPrescription2 = await models.Prescription.create({
          medicationId: secondMedication.id,
          prescriberId: app.user.id,
          doseAmount: 2,
          dosingUnit: 'mg',
          dispensingUnit: 'mg',
          frequency: 'Immediately',
          route: 'oral',
          date: '2025-01-01',
          startDate: getCurrentDateTimeString(),
          isOngoing: true,
        });

        await models.PatientOngoingPrescription.bulkCreate([
          {
            patientId: patient.id,
            prescriptionId: ongoingPrescription1.id,
          },
          {
            patientId: patient.id,
            prescriptionId: ongoingPrescription2.id,
          },
        ]);

        const result = await app.post('/api/medication/import-ongoing').send({
          encounterId: medicationEncounter.id,
          medications: [
            { prescriptionId: ongoingPrescription1.id, quantity: 10, repeats: 1 },
            { prescriptionId: ongoingPrescription2.id, quantity: 20, repeats: 2 },
          ],
          prescriberId: app.user.id,
        });
        expect(result).toHaveSucceeded();
        expect(result.body.count).toEqual(2);
        expect(result.body.data).toHaveLength(2);
        expect(result.body.data[0].medicationId).toEqual(testMedication.id);
        expect(result.body.data[1].medicationId).toEqual(secondMedication.id);
      });

      it('should get medications for an encounter', async () => {
        const result = await app.get(`/api/encounter/${medicationEncounter.id}/medications`);
        expect(result).toHaveSucceeded();
        const { body } = result;
        expect(body.count).toBeGreaterThan(0);
        expect(body.data[0].medicationId).toEqual(testMedication.id);
      });

      it('should get medication reference info when listing encounters', async () => {
        const result = await app.get(`/api/encounter/${medicationEncounter.id}/medications`);
        expect(result).toHaveSucceeded();
        const { body } = result;
        expect(body.count).toBeGreaterThan(0);
        expect(body.data[0].medication.name).toEqual('Checkizol');
        expect(body.data[0].medication.code).toEqual('check');
      });

      // spec: DQLIM#sending-to-pharmacy, DQLIM#discharging
      it('should get the drug limits and units with each encounter medication', async () => {
        await models.ReferenceDrug.create(
          fake(models.ReferenceDrug, {
            referenceDataId: testMedication.id,
            isSensitive: false,
            doseMax: 2,
            dispensingQuantityMax: 100,
            dosingUnit: 'Tablet',
            dispensingUnit: 'Pack',
          }),
        );

        const result = await app.get(`/api/encounter/${medicationEncounter.id}/medications`);
        expect(result).toHaveSucceeded();
        const row = result.body.data.find(item => item.medicationId === testMedication.id);
        expect(Number(row.medication.referenceDrug.doseMax)).toBe(2);
        expect(row.medication.referenceDrug.dispensingQuantityMax).toBe(100);
        // A warning gives the limit in the drug's current units.
        expect(row.medication.referenceDrug).toMatchObject({
          dosingUnit: 'Tablet',
          dispensingUnit: 'Pack',
        });
      });

      it('should reject creating medication when encounter is discharged', async () => {
        // Discharge the encounter first
        const endDate = getCurrentDateTimeString();
        await app.put(`/api/encounter/${medicationEncounter.id}`).send({
          endDate,
          discharge: {
            dischargerId: app.user.id,
          },
        });

        const result = await app
          .post(`/api/medication/encounterPrescription/${medicationEncounter.id}`)
          .send({
            medicationId: testMedication.id,
            prescriberId: app.user.id,
            doseAmount: 1,
            dosingUnit: '%',
            dispensingUnit: '%',
            frequency: 'Immediately',
            route: 'dermal',
            date: '2025-01-01',
            startDate: getCurrentDateTimeString(),
          });
        expect(result).toHaveRequestError();
        expect(result.body.error.message).toContain('is discharged');
      });

      it('should reject creating medication set when encounter is discharged', async () => {
        const result = await app.post('/api/medication/medication-set').send({
          encounterId: medicationEncounter.id,
          medicationSet: [
            {
              medicationId: testMedication.id,
              prescriberId: app.user.id,
              doseAmount: 1,
              dosingUnit: '%',
              dispensingUnit: '%',
              frequency: 'Immediately',
              route: 'dermal',
              date: '2025-01-01',
              startDate: getCurrentDateTimeString(),
            },
          ],
        });
        expect(result).toHaveRequestError();
        expect(result.body.error.message).toContain('is discharged');
      });

      it('should reject importing ongoing medications when encounter is discharged', async () => {
        const ongoingPrescription = await models.Prescription.create({
          medicationId: testMedication.id,
          prescriberId: app.user.id,
          doseAmount: 1,
          dosingUnit: '%',
          dispensingUnit: '%',
          frequency: 'Immediately',
          route: 'dermal',
          date: '2025-01-01',
          startDate: getCurrentDateTimeString(),
          isOngoing: true,
        });

        await models.PatientOngoingPrescription.create({
          patientId: patient.id,
          prescriptionId: ongoingPrescription.id,
        });

        const result = await app.post('/api/medication/import-ongoing').send({
          encounterId: medicationEncounter.id,
          medications: [{ prescriptionId: ongoingPrescription.id, quantity: 10, repeats: 1 }],
          prescriberId: app.user.id,
        });
        expect(result).toHaveRequestError();
        expect(result.body.error.message).toContain('is discharged');
      });
    });

    describe('pharmacyOrder', () => {
      let pharmacyOrderEncounter = null;
      let testPrescription = null;

      beforeAll(async () => {
        pharmacyOrderEncounter = await models.Encounter.create({
          ...(await createDummyEncounter(models)),
          patientId: patient.id,
          reasonForEncounter: 'medication test',
        });

        const testMedication = await models.ReferenceData.create({
          type: 'drug',
          name: 'Checkizol',
          code: 'check',
        });

        testPrescription = await models.Prescription.create(
          fake(models.Prescription, {
            patientId: patient.id,
            prescriberId: app.user.id,
            medicationId: testMedication.id,
          }),
        );

        await models.EncounterPrescription.create({
          encounterId: pharmacyOrderEncounter.id,
          prescriptionId: testPrescription.id,
        });
      });

      afterEach(async () => {
        await models.PharmacyOrderPrescription.truncate({ cascade: true, force: true });
        await models.PharmacyOrder.truncate({ cascade: true, force: true });
      });

      it('should record a pharmacy order', async () => {
        const comments = 'test comments';
        const result = await app
          .post(`/api/encounter/${pharmacyOrderEncounter.id}/pharmacyOrder`)
          .send({
            orderingClinicianId: app.user.id,
            comments,
            isDischargePrescription: true,
            date: getCurrentDateTimeString(),
            facilityId: facilityId,
            pharmacyOrderPrescriptions: [
              {
                prescriptionId: testPrescription.id,
                quantity: 1,
                repeats: 1,
              },
            ],
          });
        expect(result).toHaveSucceeded();
        expect(result.body.id).toBeTruthy();
        expect(result.body.comments).toBe(comments);
        expect(result.body.isDischargePrescription).toBe(true);
        expect(result.body.orderingClinicianId).toBe(app.user.id);
        const pharmacyOrderId = result.body.id;
        const pharmacyOrderPrescriptions = await models.PharmacyOrderPrescription.findAll({
          where: { pharmacyOrderId },
        });
        expect(pharmacyOrderPrescriptions).toHaveLength(1);
        expect(pharmacyOrderPrescriptions[0].prescriptionId).toBe(testPrescription.id);
        expect(pharmacyOrderPrescriptions[0].quantity).toBe(1);
        expect(pharmacyOrderPrescriptions[0].repeats).toBe(1);
      });

      it('should return the last ordered date time string of the medication has been ordered', async () => {
        const firstOrderedAt = '2020-01-01 09:00:00';
        const lastOrderedAt = '2020-01-15 14:30:00';

        const firstOrder = await app
          .post(`/api/encounter/${pharmacyOrderEncounter.id}/pharmacyOrder`)
          .send({
            orderingClinicianId: app.user.id,
            facilityId: facilityId,
            pharmacyOrderPrescriptions: [
              {
                prescriptionId: testPrescription.id,
                quantity: 1,
                repeats: 1,
              },
            ],
          });
        expect(firstOrder).toHaveSucceeded();

        const secondOrder = await app
          .post(`/api/encounter/${pharmacyOrderEncounter.id}/pharmacyOrder`)
          .send({
            orderingClinicianId: app.user.id,
            facilityId: facilityId,
            pharmacyOrderPrescriptions: [
              {
                prescriptionId: testPrescription.id,
                quantity: 2,
                repeats: 1,
              },
            ],
          });
        expect(secondOrder).toHaveSucceeded();

        await models.PharmacyOrder.update(
          { date: firstOrderedAt },
          { where: { id: firstOrder.body.id } },
        );
        await models.PharmacyOrder.update(
          { date: lastOrderedAt },
          { where: { id: secondOrder.body.id } },
        );

        const result = await app.get(`/api/encounter/${pharmacyOrderEncounter.id}/medications`);
        expect(result).toHaveSucceeded();
        const { body } = result;
        expect(body.data).toHaveLength(1);
        expect(body.data[0].lastOrderedAt).toEqual(lastOrderedAt);
      });

      it('should report no dispensed state for a medication never sent to pharmacy', async () => {
        const result = await app.get(`/api/encounter/${pharmacyOrderEncounter.id}/medications`);
        expect(result).toHaveSucceeded();
        expect(result.body.data[0].lastOrderedAt).toBeFalsy();
        expect(result.body.data[0].isLastOrderDispensed).toBeNull();
      });

      it('should report whether the most recent pharmacy request has been dispensed', async () => {
        const order = await app
          .post(`/api/encounter/${pharmacyOrderEncounter.id}/pharmacyOrder`)
          .send({
            orderingClinicianId: app.user.id,
            facilityId: facilityId,
            pharmacyOrderPrescriptions: [
              { prescriptionId: testPrescription.id, quantity: 1, repeats: 1 },
            ],
          });
        expect(order).toHaveSucceeded();

        const active = await app.get(`/api/encounter/${pharmacyOrderEncounter.id}/medications`);
        expect(active).toHaveSucceeded();
        expect(active.body.data[0].isLastOrderDispensed).toBe(false);

        await models.PharmacyOrderPrescription.update(
          { isCompleted: true },
          { where: { pharmacyOrderId: order.body.id } },
        );

        const dispensed = await app.get(`/api/encounter/${pharmacyOrderEncounter.id}/medications`);
        expect(dispensed).toHaveSucceeded();
        expect(dispensed.body.data[0].isLastOrderDispensed).toBe(true);
      });

      it('should report the dispensed state of the newest request, not an older one', async () => {
        const firstOrder = await app
          .post(`/api/encounter/${pharmacyOrderEncounter.id}/pharmacyOrder`)
          .send({
            orderingClinicianId: app.user.id,
            date: '2020-01-01 09:00:00',
            facilityId: facilityId,
            pharmacyOrderPrescriptions: [
              { prescriptionId: testPrescription.id, quantity: 1, repeats: 1 },
            ],
          });
        expect(firstOrder).toHaveSucceeded();
        await models.PharmacyOrderPrescription.update(
          { isCompleted: true },
          { where: { pharmacyOrderId: firstOrder.body.id } },
        );

        const secondOrder = await app
          .post(`/api/encounter/${pharmacyOrderEncounter.id}/pharmacyOrder`)
          .send({
            orderingClinicianId: app.user.id,
            date: '2020-01-15 14:30:00',
            facilityId: facilityId,
            pharmacyOrderPrescriptions: [
              { prescriptionId: testPrescription.id, quantity: 2, repeats: 1 },
            ],
          });
        expect(secondOrder).toHaveSucceeded();

        const result = await app.get(`/api/encounter/${pharmacyOrderEncounter.id}/medications`);
        expect(result).toHaveSucceeded();
        // The older request was dispensed, the newer one is still active.
        expect(result.body.data[0].lastOrderedAt).toEqual('2020-01-15 14:30:00');
        expect(result.body.data[0].isLastOrderDispensed).toBe(false);
      });

      // A cancelled request is soft-deleted, so it must not count as the last-sent one even when
      // it is the most recent request on the prescription.
      it('skips a cancelled request in favour of the newest surviving one', async () => {
        const survivingOrder = await app
          .post(`/api/encounter/${pharmacyOrderEncounter.id}/pharmacyOrder`)
          .send({
            orderingClinicianId: app.user.id,
            date: '2020-01-01 09:00:00',
            facilityId: facilityId,
            pharmacyOrderPrescriptions: [
              { prescriptionId: testPrescription.id, quantity: 1, repeats: 1 },
            ],
          });
        expect(survivingOrder).toHaveSucceeded();

        const cancelledOrder = await app
          .post(`/api/encounter/${pharmacyOrderEncounter.id}/pharmacyOrder`)
          .send({
            orderingClinicianId: app.user.id,
            date: '2020-01-10 09:00:00',
            facilityId: facilityId,
            pharmacyOrderPrescriptions: [
              { prescriptionId: testPrescription.id, quantity: 1, repeats: 1 },
            ],
          });
        expect(cancelledOrder).toHaveSucceeded();
        const [cancelledOrderPrescription] = await models.PharmacyOrderPrescription.findAll({
          where: { pharmacyOrderId: cancelledOrder.body.id },
        });
        const deleteResult = await app.delete(
          `/api/medication/medication-requests/${cancelledOrderPrescription.id}`,
        );
        expect(deleteResult).toHaveSucceeded();

        const result = await app.get(`/api/encounter/${pharmacyOrderEncounter.id}/medications`);
        expect(result).toHaveSucceeded();
        expect(result.body.data[0].lastOrderedAt).toEqual('2020-01-01 09:00:00');
        expect(result.body.data[0].isLastOrderDispensed).toBe(false);
      });

      it('should report no last-sent state when every request has been cancelled', async () => {
        const order = await app
          .post(`/api/encounter/${pharmacyOrderEncounter.id}/pharmacyOrder`)
          .send({
            orderingClinicianId: app.user.id,
            facilityId: facilityId,
            pharmacyOrderPrescriptions: [
              { prescriptionId: testPrescription.id, quantity: 1, repeats: 1 },
            ],
          });
        expect(order).toHaveSucceeded();
        const [orderPrescription] = await models.PharmacyOrderPrescription.findAll({
          where: { pharmacyOrderId: order.body.id },
        });
        const deleteResult = await app.delete(
          `/api/medication/medication-requests/${orderPrescription.id}`,
        );
        expect(deleteResult).toHaveSucceeded();

        const result = await app.get(`/api/encounter/${pharmacyOrderEncounter.id}/medications`);
        expect(result).toHaveSucceeded();
        expect(result.body.data[0].lastOrderedAt).toBeFalsy();
        expect(result.body.data[0].isLastOrderDispensed).toBeNull();
      });
    });

    // pharmacyRequestAt/isPharmacyRequestDispensed sit alongside lastOrderedAt on the same rows and
    // answer a different question: which request should a user act on next (the earliest still
    // awaiting dispense, else the latest dispensed one), ignoring cancelled requests entirely.
    describe('pharmacyOrder pharmacy request status', () => {
      let pharmacyRequestEncounter = null;
      let pharmacyRequestPrescription = null;

      beforeAll(async () => {
        pharmacyRequestEncounter = await models.Encounter.create({
          ...(await createDummyEncounter(models)),
          patientId: patient.id,
          reasonForEncounter: 'pharmacy request status test',
        });

        const testMedication = await models.ReferenceData.create({
          type: 'drug',
          name: 'Pharmacyrequeststatuszol',
          code: 'pharmacyrequeststatus',
        });

        pharmacyRequestPrescription = await models.Prescription.create(
          fake(models.Prescription, {
            patientId: patient.id,
            prescriberId: app.user.id,
            medicationId: testMedication.id,
          }),
        );

        await models.EncounterPrescription.create({
          encounterId: pharmacyRequestEncounter.id,
          prescriptionId: pharmacyRequestPrescription.id,
        });
      });

      afterEach(async () => {
        await models.PharmacyOrderPrescription.truncate({ cascade: true, force: true });
        await models.PharmacyOrder.truncate({ cascade: true, force: true });
      });

      const orderPharmacyRequest = async ({ date, isCompleted = false, cancelled = false }) => {
        const order = await app
          .post(`/api/encounter/${pharmacyRequestEncounter.id}/pharmacyOrder`)
          .send({
            orderingClinicianId: app.user.id,
            date,
            facilityId,
            pharmacyOrderPrescriptions: [
              { prescriptionId: pharmacyRequestPrescription.id, quantity: 1, repeats: 1 },
            ],
          });
        expect(order).toHaveSucceeded();

        const [orderPrescription] = await models.PharmacyOrderPrescription.findAll({
          where: { pharmacyOrderId: order.body.id },
        });
        if (isCompleted) {
          await orderPrescription.update({ isCompleted: true });
        }
        if (cancelled) {
          const deleteResult = await app.delete(
            `/api/medication/medication-requests/${orderPrescription.id}`,
          );
          expect(deleteResult).toHaveSucceeded();
        }
      };

      const fetchPharmacyRequest = async () => {
        const result = await app.get(`/api/encounter/${pharmacyRequestEncounter.id}/medications`);
        expect(result).toHaveSucceeded();
        const row = result.body.data.find(p => p.id === pharmacyRequestPrescription.id);
        expect(row).toBeDefined();
        return {
          pharmacyRequestAt: row.pharmacyRequestAt,
          isPharmacyRequestDispensed: row.isPharmacyRequestDispensed,
        };
      };

      it('reports nothing for a prescription never sent to pharmacy', async () => {
        const status = await fetchPharmacyRequest();

        expect(status).toEqual({ pharmacyRequestAt: null, isPharmacyRequestDispensed: null });
      });

      it('reports nothing when every request has been cancelled', async () => {
        await orderPharmacyRequest({ date: '2020-01-01 09:00:00', cancelled: true });

        const status = await fetchPharmacyRequest();

        expect(status).toEqual({ pharmacyRequestAt: null, isPharmacyRequestDispensed: null });
      });

      it('reports the single request when there is only one', async () => {
        await orderPharmacyRequest({ date: '2020-01-01 09:00:00' });

        const status = await fetchPharmacyRequest();

        expect(status).toEqual({
          pharmacyRequestAt: '2020-01-01 09:00:00',
          isPharmacyRequestDispensed: false,
        });
      });

      it('picks the earliest active request over later active and dispensed requests', async () => {
        await orderPharmacyRequest({ date: '2020-01-20 09:00:00', isCompleted: true });
        await orderPharmacyRequest({ date: '2020-01-05 09:00:00' });
        await orderPharmacyRequest({ date: '2020-01-10 09:00:00' });

        const status = await fetchPharmacyRequest();

        expect(status).toEqual({
          pharmacyRequestAt: '2020-01-05 09:00:00',
          isPharmacyRequestDispensed: false,
        });
      });

      it('ignores cancelled requests when picking the earliest active request', async () => {
        await orderPharmacyRequest({ date: '2020-01-01 09:00:00', cancelled: true });
        await orderPharmacyRequest({ date: '2020-01-10 09:00:00' });

        const status = await fetchPharmacyRequest();

        expect(status).toEqual({
          pharmacyRequestAt: '2020-01-10 09:00:00',
          isPharmacyRequestDispensed: false,
        });
      });

      it('falls back to the latest dispensed request when every surviving request has been dispensed', async () => {
        await orderPharmacyRequest({ date: '2020-01-01 09:00:00', isCompleted: true });
        await orderPharmacyRequest({ date: '2020-01-10 09:00:00', isCompleted: true });
        // A later, cancelled active request must not win over the latest genuine dispensed one.
        await orderPharmacyRequest({ date: '2020-01-20 09:00:00', cancelled: true });

        const status = await fetchPharmacyRequest();

        expect(status).toEqual({
          pharmacyRequestAt: '2020-01-10 09:00:00',
          isPharmacyRequestDispensed: true,
        });
      });

      // The two rules disagree here, which is the whole reason both fields exist: the column
      // surfaces the older outstanding request, while the recency check follows the newest send.
      it('reports a different request to lastOrderedAt when an older request is still outstanding', async () => {
        await orderPharmacyRequest({ date: '2020-01-01 09:00:00' });
        await orderPharmacyRequest({ date: '2020-01-20 09:00:00', isCompleted: true });

        const result = await app.get(`/api/encounter/${pharmacyRequestEncounter.id}/medications`);
        expect(result).toHaveSucceeded();
        const row = result.body.data.find(p => p.id === pharmacyRequestPrescription.id);

        expect(row.pharmacyRequestAt).toEqual('2020-01-01 09:00:00');
        expect(row.isPharmacyRequestDispensed).toBe(false);
        expect(row.lastOrderedAt).toEqual('2020-01-20 09:00:00');
        expect(row.isLastOrderDispensed).toBe(true);
      });
    });

    describe('discharge pharmacy orders', () => {
      let dischargeMedication = null;

      const createEncounterToDischarge = async ({ medicationId } = {}) => {
        const encounterToDischarge = await models.Encounter.create({
          ...(await createDummyEncounter(models)),
          patientId: patient.id,
          endDate: null,
          reasonForEncounter: 'discharge pharmacy order test',
        });
        const prescription = await models.Prescription.create(
          fake(models.Prescription, {
            patientId: patient.id,
            prescriberId: app.user.id,
            medicationId: medicationId ?? dischargeMedication.id,
          }),
        );
        await models.EncounterPrescription.create({
          encounterId: encounterToDischarge.id,
          prescriptionId: prescription.id,
        });
        return { encounterToDischarge, prescription };
      };

      /**
       * One of the patient's other ongoing medications — listed on the discharge alongside the
       * encounter's own prescriptions, but belonging to the patient rather than the encounter.
       */
      const createOngoingPrescription = async () => {
        const medication = await models.ReferenceData.create(
          fake(models.ReferenceData, { type: 'drug' }),
        );
        // The ongoing-prescriptions listing filters on the drug's sensitivity, so it needs a row.
        await models.ReferenceDrug.create(
          fake(models.ReferenceDrug, { referenceDataId: medication.id, isSensitive: false }),
        );
        const prescription = await models.Prescription.create(
          fake(models.Prescription, {
            patientId: patient.id,
            prescriberId: app.user.id,
            medicationId: medication.id,
            startDate: getCurrentDateTimeString(),
            isOngoing: true,
          }),
        );
        await models.PatientOngoingPrescription.create(
          fake(models.PatientOngoingPrescription, {
            patientId: patient.id,
            prescriptionId: prescription.id,
          }),
        );
        return prescription;
      };

      beforeAll(async () => {
        dischargeMedication = await models.ReferenceData.create({
          type: 'drug',
          name: 'Dischargizol',
          code: 'dischargizol',
        });
      });

      afterEach(async () => {
        await models.PharmacyOrderPrescription.truncate({ cascade: true, force: true });
        await models.PharmacyOrder.truncate({ cascade: true, force: true });
      });

      it('places a pharmacy order for the medications selected on the discharge', async () => {
        const { encounterToDischarge, prescription } = await createEncounterToDischarge();

        const result = await app.put(`/api/encounter/${encounterToDischarge.id}`).send({
          endDate: getCurrentDateTimeString(),
          discharge: { encounterId: encounterToDischarge.id, dischargerId: app.user.id },
          medications: {
            [prescription.id]: { quantity: 12, repeats: 2, sendToPharmacy: true },
          },
          pharmacyOrder: { orderingClinicianId: app.user.id },
        });
        expect(result).toHaveSucceeded();

        const orders = await models.PharmacyOrder.findAll({
          where: { encounterId: encounterToDischarge.id },
        });
        expect(orders).toHaveLength(1);
        expect(orders[0].orderingClinicianId).toEqual(app.user.id);
        // Taken from the discharging user's token rather than the request body.
        expect(orders[0].facilityId).toEqual(facilityId);
        // Anything ordered from a discharge is an outpatient/discharge prescription.
        expect(orders[0].isDischargePrescription).toBe(true);

        const lines = await models.PharmacyOrderPrescription.findAll({
          where: { pharmacyOrderId: orders[0].id },
        });
        expect(lines).toHaveLength(1);
        expect(lines[0]).toMatchObject({
          prescriptionId: prescription.id,
          quantity: 12,
          repeats: 2,
        });
      });

      it('places no pharmacy order when nothing is selected to send', async () => {
        const { encounterToDischarge, prescription } = await createEncounterToDischarge();

        const result = await app.put(`/api/encounter/${encounterToDischarge.id}`).send({
          endDate: getCurrentDateTimeString(),
          discharge: { encounterId: encounterToDischarge.id, dischargerId: app.user.id },
          medications: {
            [prescription.id]: { quantity: 12, repeats: 2, sendToPharmacy: false },
          },
          pharmacyOrder: { orderingClinicianId: app.user.id },
        });
        expect(result).toHaveSucceeded();

        const orders = await models.PharmacyOrder.findAll({
          where: { encounterId: encounterToDischarge.id },
        });
        expect(orders).toHaveLength(0);
      });

      // The lines have to point back at the ongoing prescription as well, because the patient-level
      // last-sent state is resolved through ongoing_prescription_id rather than prescription_id.
      it('points the PharmacyOrderPrescription at the ongoingPrescription only when an ongoing medication was selected', async () => {
        const { encounterToDischarge, prescription } = await createEncounterToDischarge();
        const ongoingPrescription = await createOngoingPrescription();

        const result = await app.put(`/api/encounter/${encounterToDischarge.id}`).send({
          endDate: getCurrentDateTimeString(),
          discharge: { encounterId: encounterToDischarge.id, dischargerId: app.user.id },
          medications: {
            [prescription.id]: { quantity: 12, repeats: 2, sendToPharmacy: true },
            [ongoingPrescription.id]: { quantity: 8, repeats: 1, sendToPharmacy: true },
          },
          pharmacyOrder: { orderingClinicianId: app.user.id },
        });
        expect(result).toHaveSucceeded();

        const orders = await models.PharmacyOrder.findAll({
          where: { encounterId: encounterToDischarge.id },
        });
        expect(orders).toHaveLength(1);

        const lines = await models.PharmacyOrderPrescription.findAll({
          where: { pharmacyOrderId: orders[0].id },
        });
        expect(lines).toHaveLength(2);

        const encounterLine = lines.find(line => line.prescriptionId === prescription.id);
        expect(encounterLine.ongoingPrescriptionId).toBeNull();

        const ongoingLine = lines.find(line => line.prescriptionId === ongoingPrescription.id);
        expect(ongoingLine.ongoingPrescriptionId).toEqual(ongoingPrescription.id);
      });

      it('resolves last sent on the patient’s ongoing medications after the discharge', async () => {
        const { encounterToDischarge } = await createEncounterToDischarge();
        const ongoingPrescription = await createOngoingPrescription();

        const before = await app.get(`/api/patient/${patient.id}/ongoing-prescriptions`);
        expect(before).toHaveSucceeded();
        const beforeRow = before.body.data.find(p => p.id === ongoingPrescription.id);
        expect(beforeRow.lastOrderedAt).toBeFalsy();

        const result = await app.put(`/api/encounter/${encounterToDischarge.id}`).send({
          endDate: getCurrentDateTimeString(),
          discharge: { encounterId: encounterToDischarge.id, dischargerId: app.user.id },
          medications: {
            [ongoingPrescription.id]: { quantity: 8, repeats: 1, sendToPharmacy: true },
          },
          pharmacyOrder: { orderingClinicianId: app.user.id },
        });
        expect(result).toHaveSucceeded();

        const after = await app.get(`/api/patient/${patient.id}/ongoing-prescriptions`);
        expect(after).toHaveSucceeded();
        const afterRow = after.body.data.find(p => p.id === ongoingPrescription.id);
        expect(afterRow.lastOrderedAt).toBeTruthy();
        expect(afterRow.isLastOrderDispensed).toBe(false);
      });

      // The dispensing quantity is what the discharge records against the prescription, so it is
      // stored for every listed medication — not only the ones going to pharmacy.
      it('records the dispensing quantity and repeats on every listed prescription', async () => {
        const { encounterToDischarge, prescription } = await createEncounterToDischarge();
        const notSentPrescription = await createOngoingPrescription();

        const result = await app.put(`/api/encounter/${encounterToDischarge.id}`).send({
          endDate: getCurrentDateTimeString(),
          discharge: { encounterId: encounterToDischarge.id, dischargerId: app.user.id },
          medications: {
            [prescription.id]: { quantity: 12, repeats: 2, sendToPharmacy: true },
            [notSentPrescription.id]: { quantity: 4, repeats: 1, sendToPharmacy: false },
          },
          pharmacyOrder: { orderingClinicianId: app.user.id },
        });
        expect(result).toHaveSucceeded();

        await prescription.reload();
        expect(prescription.quantity).toBe(12);
        expect(prescription.repeats).toBe(2);

        await notSentPrescription.reload();
        expect(notSentPrescription.quantity).toBe(4);
        expect(notSentPrescription.repeats).toBe(1);
      });

      // Mirrors the form, where the ordering prescriber is inactive until something is selected.
      it('needs no ordering prescriber when nothing is being sent', async () => {
        const { encounterToDischarge, prescription } = await createEncounterToDischarge();

        const result = await app.put(`/api/encounter/${encounterToDischarge.id}`).send({
          endDate: getCurrentDateTimeString(),
          discharge: { encounterId: encounterToDischarge.id, dischargerId: app.user.id },
          medications: {
            [prescription.id]: { quantity: 12, repeats: 2, sendToPharmacy: false },
          },
        });
        expect(result).toHaveSucceeded();

        const orders = await models.PharmacyOrder.findAll({
          where: { encounterId: encounterToDischarge.id },
        });
        expect(orders).toHaveLength(0);

        const discharged = await models.Encounter.findByPk(encounterToDischarge.id);
        expect(discharged.endDate).toBeTruthy();
      });

      it('rolls the discharge back when the pharmacy order cannot be placed', async () => {
        const { encounterToDischarge, prescription } = await createEncounterToDischarge();

        const result = await app.put(`/api/encounter/${encounterToDischarge.id}`).send({
          endDate: getCurrentDateTimeString(),
          discharge: { encounterId: encounterToDischarge.id, dischargerId: app.user.id },
          medications: {
            [prescription.id]: { quantity: 12, repeats: 2, sendToPharmacy: true },
          },
          pharmacyOrder: {},
        });
        expect(result).toHaveRequestError();

        const orders = await models.PharmacyOrder.findAll({
          where: { encounterId: encounterToDischarge.id },
        });
        expect(orders).toHaveLength(0);

        // The patient must not be left discharged with no order.
        const notDischarged = await models.Encounter.findByPk(encounterToDischarge.id);
        expect(notDischarged.endDate).toBeFalsy();
        const discharges = await models.Discharge.findAll({
          where: { encounterId: encounterToDischarge.id },
        });
        expect(discharges).toHaveLength(0);
      });

      describe('permissions', () => {
        disableHardcodedPermissionsForSuite();

        // Enough to discharge a patient, but not to place a pharmacy order.
        const DISCHARGE_PERMISSIONS = [
          ['read', 'Encounter'],
          ['write', 'Encounter'],
          ['write', 'Discharge'],
        ];
        const ORDERING_PERMISSIONS = [
          ...DISCHARGE_PERMISSIONS,
          ['create', 'MedicationRequest'],
          ['read', 'Medication'],
        ];

        let sensitiveMedication = null;

        const dischargeWith = (permittedApp, { encounterToDischarge, prescription }, medications) =>
          permittedApp.put(`/api/encounter/${encounterToDischarge.id}`).send({
            endDate: getCurrentDateTimeString(),
            discharge: {
              encounterId: encounterToDischarge.id,
              dischargerId: permittedApp.user.id,
            },
            medications: { [prescription.id]: medications },
            pharmacyOrder: { orderingClinicianId: permittedApp.user.id },
          });

        const expectNothingHappened = async encounterToDischarge => {
          const orders = await models.PharmacyOrder.findAll({
            where: { encounterId: encounterToDischarge.id },
          });
          expect(orders).toHaveLength(0);
          // A rejected order must not leave the patient discharged.
          const reloaded = await models.Encounter.findByPk(encounterToDischarge.id);
          expect(reloaded.endDate).toBeFalsy();
        };

        beforeAll(async () => {
          sensitiveMedication = await models.ReferenceData.create({
            type: 'drug',
            name: 'Sensitivizol',
            code: 'sensitivizol',
          });
          await models.ReferenceDrug.create(
            fake(models.ReferenceDrug, {
              referenceDataId: sensitiveMedication.id,
              isSensitive: true,
            }),
          );
        });

        it('rejects a user with no permissions', async () => {
          const arranged = await createEncounterToDischarge();
          const noPermsApp = await baseApp.asRole('base');

          const result = await dischargeWith(noPermsApp, arranged, {
            quantity: 12,
            repeats: 2,
            sendToPharmacy: true,
          });

          expect(result).toBeForbidden();
          await expectNothingHappened(arranged.encounterToDischarge);
        });

        it('rejects a user who can discharge but cannot create medication requests', async () => {
          const arranged = await createEncounterToDischarge();
          const dischargeOnlyApp = await baseApp.asNewRole(DISCHARGE_PERMISSIONS);

          const result = await dischargeWith(dischargeOnlyApp, arranged, {
            quantity: 12,
            repeats: 2,
            sendToPharmacy: true,
          });

          expect(result).toBeForbidden();
          await expectNothingHappened(arranged.encounterToDischarge);
        });

        it('lets a user who cannot create medication requests discharge without ordering', async () => {
          const arranged = await createEncounterToDischarge();
          const dischargeOnlyApp = await baseApp.asNewRole(DISCHARGE_PERMISSIONS);

          const result = await dischargeWith(dischargeOnlyApp, arranged, {
            quantity: 12,
            repeats: 2,
            sendToPharmacy: false,
          });

          expect(result).toHaveSucceeded();
          const orders = await models.PharmacyOrder.findAll({
            where: { encounterId: arranged.encounterToDischarge.id },
          });
          expect(orders).toHaveLength(0);
        });

        it('rejects ordering a sensitive medication without read SensitiveMedication', async () => {
          const arranged = await createEncounterToDischarge({
            medicationId: sensitiveMedication.id,
          });
          const orderingApp = await baseApp.asNewRole(ORDERING_PERMISSIONS);

          const result = await dischargeWith(orderingApp, arranged, {
            quantity: 12,
            repeats: 2,
            sendToPharmacy: true,
          });

          expect(result).toBeForbidden();
          await expectNothingHappened(arranged.encounterToDischarge);
        });

        it('lets a user with read SensitiveMedication order a sensitive medication', async () => {
          const arranged = await createEncounterToDischarge({
            medicationId: sensitiveMedication.id,
          });
          const sensitiveApp = await baseApp.asNewRole([
            ...ORDERING_PERMISSIONS,
            ['read', 'SensitiveMedication'],
          ]);

          const result = await dischargeWith(sensitiveApp, arranged, {
            quantity: 12,
            repeats: 2,
            sendToPharmacy: true,
          });

          expect(result).toHaveSucceeded();
          const orders = await models.PharmacyOrder.findAll({
            where: { encounterId: arranged.encounterToDischarge.id },
          });
          expect(orders).toHaveLength(1);
        });
      });
    });

    describe('vitals', () => {
      let vitalsEncounter = null;
      let vitalsPatient = null;

      beforeAll(async () => {
        // The original patient may or may not have a current encounter
        // So let's create a specific one for vitals testing
        vitalsPatient = await models.Patient.create(await createDummyPatient(models));
        vitalsEncounter = await models.Encounter.create({
          ...(await createDummyEncounter(models, { endDate: null })),
          patientId: vitalsPatient.id,
          reasonForEncounter: 'vitals test',
        });

        await setupSurveyFromObject(models, {
          program: {
            id: 'vitals-program',
          },
          survey: {
            id: 'vitals-survey',
            survey_type: 'vitals',
          },
          questions: [
            {
              name: 'PatientVitalsDate',
              type: 'Date',
            },
            {
              name: 'PatientVitalsWeight',
              type: 'Number',
            },
            {
              name: 'PatientVitalsHeight',
              type: 'Number',
            },
            {
              name: 'PatientVitalsHeartRate',
              type: 'Number',
            },
            {
              name: 'PatientVitalsSBP',
              type: 'Number',
            },
          ],
        });
      });

      describe('basic vital features', () => {
        beforeEach(async () => {
          await models.VitalLog.truncate({});
          await models.SurveyResponseAnswer.truncate({});
          await models.SurveyResponse.truncate({});
        });
        it('should record a new vitals reading', async () => {
          const submissionDate = getCurrentDateTimeString();
          const result = await app.post('/api/surveyResponse').send({
            surveyId: 'vitals-survey',
            patientId: vitalsPatient.id,
            startTime: submissionDate,
            endTime: submissionDate,
            answers: {
              'pde-PatientVitalsDate': submissionDate,
              'pde-PatientVitalsHeartRate': 1234,
            },
            facilityId,
          });
          expect(result).toHaveSucceeded();
          const saved = await models.SurveyResponseAnswer.findOne({
            where: { dataElementId: 'pde-PatientVitalsHeartRate', body: '1234' },
          });
          expect(saved).toHaveProperty('body', '1234');
        });

        it('should get vitals readings for an encounter', async () => {
          const submissionDate = getCurrentDateTimeString();
          const answers = {
            'pde-PatientVitalsDate': submissionDate,
            'pde-PatientVitalsHeartRate': 123,
            'pde-PatientVitalsHeight': 456,
            'pde-PatientVitalsWeight': 789,
          };
          await app.post('/api/surveyResponse').send({
            surveyId: 'vitals-survey',
            patientId: vitalsPatient.id,
            startTime: submissionDate,
            endTime: submissionDate,
            answers,
            facilityId,
          });
          const result = await app.get(`/api/encounter/${vitalsEncounter.id}/vitals`);
          expect(result).toHaveSucceeded();
          const { body } = result;
          expect(body).toHaveProperty('count');
          expect(body.count).toBeGreaterThan(0);
          expect(body).toHaveProperty('data');
          expect(body.data).toEqual(
            expect.arrayContaining(
              Object.entries(answers).map(([key, value]) =>
                expect.objectContaining({
                  dataElementId: key,
                  records: {
                    [submissionDate]: expect.objectContaining({
                      id: expect.any(String),
                      body: value.toString(),
                      logs: null,
                    }),
                  },
                }),
              ),
            ),
          );
        });

        describe('order', () => {
          const earlierDate = '2026-01-01 10:00:00';
          const laterDate = '2026-01-02 10:00:00';

          beforeEach(async () => {
            for (const date of [earlierDate, laterDate]) {
              await app.post('/api/surveyResponse').send({
                surveyId: 'vitals-survey',
                patientId: vitalsPatient.id,
                startTime: date,
                endTime: date,
                answers: {
                  'pde-PatientVitalsDate': date,
                  'pde-PatientVitalsHeartRate': 80,
                },
                facilityId,
              });
            }
          });

          const getRecordedDates = async order => {
            const result = await app
              .get(`/api/encounter/${vitalsEncounter.id}/vitals`)
              .query({ rowsPerPage: 1, ...(order && { order }) });
            expect(result).toHaveSucceeded();
            const dateElement = result.body.data.find(
              ({ dataElementId }) => dataElementId === 'pde-PatientVitalsDate',
            );
            return Object.keys(dateElement.records);
          };

          it('should return the latest reading first by default', async () => {
            expect(await getRecordedDates()).toEqual([laterDate]);
          });

          it('should return readings in the requested order, in either case', async () => {
            expect(await getRecordedDates('ASC')).toEqual([earlierDate]);
            expect(await getRecordedDates('asc')).toEqual([earlierDate]);
            expect(await getRecordedDates('desc')).toEqual([laterDate]);
          });

          it('should reject an order other than ascending or descending', async () => {
            const result = await app
              .get(`/api/encounter/${vitalsEncounter.id}/vitals`)
              .query({ order: 'body' });
            expect(result).toHaveRequestError();
          });
        });
      });

      describe('vitals data by data element id', () => {
        const nullAnswer = {
          responseId: 'response_id_5',
          submissionDate: formatISO9075(addHours(new Date(), -5)),
          value: 'null', // null value exist on the databases for historical reasons
        };
        const answers = [
          {
            responseId: 'response_id_1',
            submissionDate: formatISO9075(addHours(new Date(), -1)),
            value: 122,
          },
          {
            responseId: 'response_id_2',
            submissionDate: formatISO9075(addHours(new Date(), -3)),
            value: 155,
          },
          {
            responseId: 'response_id_3',
            submissionDate: formatISO9075(addHours(new Date(), -2)),
            value: 133,
          },
          {
            responseId: 'response_id_4',
            submissionDate: formatISO9075(addHours(new Date(), -4)),
            value: '',
          },
          nullAnswer,
        ];
        const patientVitalSbpKey = VITALS_DATA_ELEMENT_IDS.sbp;

        beforeAll(async () => {
          for (const answer of answers) {
            const { submissionDate, value, responseId } = answer;
            const surveyResponseAnswersBody = {
              'pde-PatientVitalsDate': submissionDate,
              [patientVitalSbpKey]: value,
            };
            await app.post('/api/surveyResponse').send({
              id: responseId,
              surveyId: 'vitals-survey',
              patientId: vitalsPatient.id,
              startTime: submissionDate,
              endTime: submissionDate,
              answers: surveyResponseAnswersBody,
              facilityId,
            });
          }

          // Can't import null value by endpoint as it is prevented, so we have to update it manually
          await models.SurveyResponseAnswer.update(
            { body: null },
            {
              where: {
                response_id: nullAnswer.responseId,
                data_element_id: patientVitalSbpKey,
              },
            },
          );
        });

        afterAll(async () => {
          for (const answer of answers) {
            await models.SurveyResponseAnswer.destroy({
              where: {
                response_id: answer.responseId,
              },
            });
            await models.SurveyResponse.destroy({
              where: {
                id: answer.responseId,
              },
            });
          }
        });

        it('should get vital data within time frame and filter out empty and null value', async () => {
          const startDateString = formatISO9075(addHours(new Date(), -4));
          const endDateString = formatISO9075(new Date());
          const expectedAnswers = answers.filter(
            answer => answer.value !== '' && answer.value !== nullAnswer.value,
          );

          const result = await app.get(
            `/api/encounter/${vitalsEncounter.id}/graphData/vitals/${patientVitalSbpKey}?startDate=${startDateString}&endDate=${endDateString}`,
          );
          expect(result).toHaveSucceeded();
          const { body } = result;
          expect(body).toHaveProperty('count');
          expect(body.count).toEqual(expectedAnswers.length);
          expect(body).toHaveProperty('data');
          expect(body.data).toEqual(
            expect.arrayContaining(
              expectedAnswers.map(answer =>
                expect.objectContaining({
                  dataElementId: patientVitalSbpKey,
                  body: answer.value.toString(),
                  recordedDate: answer.submissionDate,
                }),
              ),
            ),
          );

          const expectedRecordedDate = [...expectedAnswers]
            .sort((a, b) => (a.submissionDate > b.submissionDate ? 1 : -1))
            .map(answer => answer.submissionDate);
          const resultRecordedDate = body.data.map(data => data.recordedDate);
          expect(resultRecordedDate).toEqual(expectedRecordedDate);
        });

        it('should get vital data on the edge of time frame (equal to startdate)', async () => {
          const startDateString = answers[0].submissionDate;
          const endDateString = formatISO9075(new Date());
          const result = await app.get(
            `/api/encounter/${vitalsEncounter.id}/graphData/vitals/${patientVitalSbpKey}?startDate=${startDateString}&endDate=${endDateString}`,
          );
          expect(result).toHaveSucceeded();
          const { body } = result;
          expect(body).toHaveProperty('count');
          expect(body.count).toEqual(1);
          expect(body).toHaveProperty('data');
          expect(body.data).toEqual(
            expect.arrayContaining([
              expect.objectContaining({
                dataElementId: patientVitalSbpKey,
                body: answers[0].value.toString(),
                recordedDate: answers[0].submissionDate,
              }),
            ]),
          );
        });
      });
    });

    describe('program responses', () => {
      disableHardcodedPermissionsForSuite();

      let surveyEncounter = null;
      let permissionApp;

      beforeAll(async () => {
        surveyEncounter = await models.Encounter.create({
          ...(await createDummyEncounter(models)),
          patientId: patient.id,
          reasonForEncounter: 'medication test',
        });
      });

      it('should only return survey responses that users have permission to', async () => {
        const { patient, survey: survey1 } = await setupSurvey({
          models,
          surveyName: 'survey-a',
          encounterId: surveyEncounter.id,
        });

        const { survey: survey2 } = await setupSurvey({
          models,
          surveyName: 'survey-b',
          patientId: patient.id,
          encounterId: surveyEncounter.id,
        });
        await setupSurvey({
          models,
          surveyName: 'survey-c',
          patientId: patient.id,
          encounterId: surveyEncounter.id,
        });

        const permissions = [
          ['read', 'Patient'],
          ['list', 'SurveyResponse'],
          ['read', 'Survey', survey1.id],
          ['read', 'Survey', survey2.id],
          // No survey 2
        ];

        permissionApp = await baseApp.asNewRole(permissions);

        const response = await permissionApp.get(`/api/patient/${patient.id}/programResponses`);
        expect(response).toHaveSucceeded();
        expect(response.body.count).toEqual(2);
        expect(response.body.data).toHaveLength(2);
      });
    });

    describe('syndromic surveillance', () => {
      disableHardcodedPermissionsForSuite();

      const FEVER_DATA_ELEMENT_ID = SYNDROMIC_SURVEILLANCE_TEST_DATA_ELEMENT_ID;
      // Enough to discharge an encounter, and nothing about forms.
      const DISCHARGE_PERMISSIONS = [
        ['read', 'Encounter'],
        ['write', 'Encounter'],
        ['write', 'Discharge'],
      ];
      // The standard permissions for submitting the syndromic surveillance form, on an encounter
      // the user can read.
      const SUBMIT_PERMISSIONS = [
        ['read', 'Encounter'],
        ['create', 'SurveyResponse'],
        ['submit', 'Survey', SYNDROMIC_SURVEILLANCE_SURVEY_ID],
      ];

      let syndromicSurveillanceSurvey = null;
      let encounterReaderApp = null;
      let dischargeApp = null;
      let submitterApp = null;

      const createOpenEncounter = async () =>
        models.Encounter.create({
          ...(await createDummyEncounter(models, { current: true })),
          patientId: patient.id,
        });

      const recordResponse = encounterId =>
        models.SurveyResponse.create({
          surveyId: syndromicSurveillanceSurvey.id,
          encounterId,
          startTime: getCurrentDateTimeString(),
          endTime: getCurrentDateTimeString(),
        });

      const findResponses = encounterId =>
        models.SurveyResponse.findAll({ where: { encounterId } });

      const getStatus = (permittedApp, encounterId) =>
        permittedApp.get(`/api/encounter/${encounterId}/syndromicSurveillance`);

      const submissionBody = {
        facilityId,
        startTime: getCurrentDateTimeString(),
        endTime: getCurrentDateTimeString(),
        answers: { [FEVER_DATA_ELEMENT_ID]: 'Yes' },
      };

      const submitFromDiagnosisPane = (permittedApp, encounterId, body = {}) =>
        permittedApp
          .post(`/api/encounter/${encounterId}/syndromicSurveillance/surveyResponse`)
          .send({ ...submissionBody, ...body });

      const submitDuringDischarge = (permittedApp, encounterId, body = {}) =>
        permittedApp
          .post(`/api/encounter/${encounterId}/syndromicSurveillance/dischargeSurveyResponse`)
          .send({ ...submissionBody, ...body });

      beforeAll(async () => {
        syndromicSurveillanceSurvey = await setupSyndromicSurveillanceSurvey(models);
        encounterReaderApp = await baseApp.asNewRole([['read', 'Encounter']]);
        dischargeApp = await baseApp.asNewRole(DISCHARGE_PERMISSIONS);
        submitterApp = await baseApp.asNewRole(SUBMIT_PERMISSIONS);
      });

      afterEach(async () => {
        await syndromicSurveillanceSurvey.update({
          visibilityStatus: VISIBILITY_STATUSES.CURRENT,
          surveyType: SURVEY_TYPES.PROGRAMS,
        });
      });

      describe('status', () => {
        it('reports an encounter with no response to the form as not completed', async () => {
          const encounter = await createOpenEncounter();

          const result = await getStatus(encounterReaderApp, encounter.id);

          expect(result).toHaveSucceeded();
          expect(result.body).toEqual({ isAvailable: true, surveyResponseId: null });
        });

        it("returns the encounter's response to the form, not another encounter's", async () => {
          const encounter = await createOpenEncounter();
          const otherEncounter = await createOpenEncounter();
          const response = await recordResponse(encounter.id);
          await recordResponse(otherEncounter.id);

          const result = await getStatus(encounterReaderApp, encounter.id);

          expect(result).toHaveSucceeded();
          expect(result.body).toEqual({ isAvailable: true, surveyResponseId: response.id });
        });

        it('reports the encounter as not completed once its response is deleted', async () => {
          const encounter = await createOpenEncounter();
          const deleted = await recordResponse(encounter.id);
          await deleted.destroy();

          const result = await getStatus(encounterReaderApp, encounter.id);

          expect(result).toHaveSucceeded();
          expect(result.body.surveyResponseId).toEqual(null);
        });

        it('reports the form as unavailable while it is historical', async () => {
          const encounter = await createOpenEncounter();
          await syndromicSurveillanceSurvey.update({
            visibilityStatus: VISIBILITY_STATUSES.HISTORICAL,
          });

          const result = await getStatus(encounterReaderApp, encounter.id);

          expect(result).toHaveSucceeded();
          expect(result.body.isAvailable).toEqual(false);
        });

        it('reports the form as unavailable while it is obsolete', async () => {
          const encounter = await createOpenEncounter();
          await syndromicSurveillanceSurvey.update({ surveyType: SURVEY_TYPES.OBSOLETE });

          const result = await getStatus(encounterReaderApp, encounter.id);

          expect(result).toHaveSucceeded();
          expect(result.body.isAvailable).toEqual(false);
        });

        it('rejects a user who cannot read the encounter', async () => {
          const encounter = await createOpenEncounter();
          const noPermsApp = await baseApp.asNewRole([]);

          const result = await getStatus(noPermsApp, encounter.id);

          expect(result).toBeForbidden();
        });

        it('returns not found for an encounter that does not exist', async () => {
          const result = await getStatus(encounterReaderApp, 'not-an-encounter');

          expect(result).toHaveStatus(404);
        });
      });

      describe('diagnosis pane', () => {
        it('records a response against the encounter for a user who can submit the form', async () => {
          const encounter = await createOpenEncounter();

          const result = await submitFromDiagnosisPane(submitterApp, encounter.id);

          expect(result).toHaveSucceeded();
          const response = await models.SurveyResponse.findByPk(result.body.id);
          expect(response.encounterId).toEqual(encounter.id);
          expect(response.surveyId).toEqual(SYNDROMIC_SURVEILLANCE_SURVEY_ID);
          const answers = await models.SurveyResponseAnswer.findAll({
            where: { responseId: response.id },
          });
          expect(answers.map(({ dataElementId, body }) => ({ dataElementId, body }))).toEqual([
            { dataElementId: FEVER_DATA_ELEMENT_ID, body: 'Yes' },
          ]);
        });

        it('records the response against the encounter and form in the route, whatever the body says', async () => {
          const encounter = await createOpenEncounter();
          const otherEncounter = await createOpenEncounter();

          const result = await submitFromDiagnosisPane(submitterApp, encounter.id, {
            encounterId: otherEncounter.id,
            surveyId: 'some-other-survey',
          });

          expect(result).toHaveSucceeded();
          const response = await models.SurveyResponse.findByPk(result.body.id);
          expect(response.encounterId).toEqual(encounter.id);
          expect(response.surveyId).toEqual(SYNDROMIC_SURVEILLANCE_SURVEY_ID);
        });

        it('rejects a second response for the encounter, keeping the first', async () => {
          const encounter = await createOpenEncounter();
          const first = await submitFromDiagnosisPane(submitterApp, encounter.id);
          expect(first).toHaveSucceeded();

          const second = await submitFromDiagnosisPane(submitterApp, encounter.id);

          expect(second).toHaveRequestError();
          const responses = await findResponses(encounter.id);
          expect(responses.map(({ id }) => id)).toEqual([first.body.id]);
        });

        it('rejects a user who cannot submit the form, and records nothing', async () => {
          const encounter = await createOpenEncounter();
          const createOnlyApp = await baseApp.asNewRole([['create', 'SurveyResponse']]);

          const result = await submitFromDiagnosisPane(createOnlyApp, encounter.id);

          expect(result).toBeForbidden();
          expect(await findResponses(encounter.id)).toHaveLength(0);
        });

        it('rejects a user who cannot create form responses, and records nothing', async () => {
          const encounter = await createOpenEncounter();
          const submitOnlyApp = await baseApp.asNewRole([
            ['read', 'Encounter'],
            ['submit', 'Survey', SYNDROMIC_SURVEILLANCE_SURVEY_ID],
          ]);

          const result = await submitFromDiagnosisPane(submitOnlyApp, encounter.id);

          expect(result).toBeForbidden();
          expect(await findResponses(encounter.id)).toHaveLength(0);
        });

        it('rejects a user with the form permissions who cannot read the encounter, and records nothing', async () => {
          const encounter = await createOpenEncounter();
          const formOnlyApp = await baseApp.asNewRole([
            ['create', 'SurveyResponse'],
            ['submit', 'Survey', SYNDROMIC_SURVEILLANCE_SURVEY_ID],
          ]);

          const result = await submitFromDiagnosisPane(formOnlyApp, encounter.id);

          expect(result).toBeForbidden();
          expect(await findResponses(encounter.id)).toHaveLength(0);
        });

        it('rejects submitting while the form is unavailable', async () => {
          const encounter = await createOpenEncounter();
          await syndromicSurveillanceSurvey.update({
            visibilityStatus: VISIBILITY_STATUSES.HISTORICAL,
          });

          const result = await submitFromDiagnosisPane(submitterApp, encounter.id);

          expect(result).toHaveStatus(404);
          expect(await findResponses(encounter.id)).toHaveLength(0);
        });

        it('rejects submitting for an encounter that has ended, and records nothing', async () => {
          const encounter = await createOpenEncounter();
          await encounter.update({ endDate: getCurrentDateTimeString() });

          const result = await submitFromDiagnosisPane(submitterApp, encounter.id);

          expect(result).toHaveRequestError();
          expect(await findResponses(encounter.id)).toHaveLength(0);
        });

        it('rejects submitting the form through the standard form response endpoint', async () => {
          const encounter = await createOpenEncounter();

          const result = await submitterApp.post('/api/surveyResponse').send({
            ...submissionBody,
            surveyId: SYNDROMIC_SURVEILLANCE_SURVEY_ID,
            encounterId: encounter.id,
            patientId: patient.id,
          });

          expect(result).toHaveRequestError();
          expect(await findResponses(encounter.id)).toHaveLength(0);
        });
      });

      describe('discharge form', () => {
        it('gives the form and its questions to a user who can discharge but has no form permissions', async () => {
          const encounter = await createOpenEncounter();

          const result = await dischargeApp.get(
            `/api/encounter/${encounter.id}/syndromicSurveillance/dischargeSurvey`,
          );

          expect(result).toHaveSucceeded();
          expect(result.body.id).toEqual(SYNDROMIC_SURVEILLANCE_SURVEY_ID);
          expect(result.body.components.map(({ dataElementId }) => dataElementId)).toEqual([
            FEVER_DATA_ELEMENT_ID,
          ]);
        });

        it('rejects fetching the form for a user who cannot write discharges', async () => {
          const encounter = await createOpenEncounter();
          const encounterWriterApp = await baseApp.asNewRole([
            ['read', 'Encounter'],
            ['write', 'Encounter'],
          ]);

          const result = await encounterWriterApp.get(
            `/api/encounter/${encounter.id}/syndromicSurveillance/dischargeSurvey`,
          );

          expect(result).toBeForbidden();
        });

        it('returns not found for the form while it is unavailable', async () => {
          const encounter = await createOpenEncounter();
          await syndromicSurveillanceSurvey.update({
            visibilityStatus: VISIBILITY_STATUSES.HISTORICAL,
          });

          const result = await dischargeApp.get(
            `/api/encounter/${encounter.id}/syndromicSurveillance/dischargeSurvey`,
          );

          expect(result).toHaveStatus(404);
        });

        it('records a response against the encounter for a user who can discharge but has no form permissions', async () => {
          const encounter = await createOpenEncounter();

          const result = await submitDuringDischarge(dischargeApp, encounter.id);

          expect(result).toHaveSucceeded();
          const response = await models.SurveyResponse.findByPk(result.body.id);
          expect(response.encounterId).toEqual(encounter.id);
          expect(response.surveyId).toEqual(SYNDROMIC_SURVEILLANCE_SURVEY_ID);
          const answers = await models.SurveyResponseAnswer.findAll({
            where: { responseId: response.id },
          });
          expect(answers.map(({ dataElementId, body }) => ({ dataElementId, body }))).toEqual([
            { dataElementId: FEVER_DATA_ELEMENT_ID, body: 'Yes' },
          ]);

          const status = await getStatus(dischargeApp, encounter.id);
          expect(status.body.surveyResponseId).toEqual(response.id);
        });

        it('rejects a response for an encounter that already has one, keeping the first', async () => {
          const encounter = await createOpenEncounter();
          const first = await submitFromDiagnosisPane(submitterApp, encounter.id);
          expect(first).toHaveSucceeded();

          const second = await submitDuringDischarge(dischargeApp, encounter.id);

          expect(second).toHaveRequestError();
          const responses = await findResponses(encounter.id);
          expect(responses.map(({ id }) => id)).toEqual([first.body.id]);
        });

        it('records the response against the encounter and form in the route, whatever the body says', async () => {
          const encounter = await createOpenEncounter();
          const otherEncounter = await createOpenEncounter();

          const result = await submitDuringDischarge(dischargeApp, encounter.id, {
            encounterId: otherEncounter.id,
            surveyId: 'some-other-survey',
          });

          expect(result).toHaveSucceeded();
          const response = await models.SurveyResponse.findByPk(result.body.id);
          expect(response.encounterId).toEqual(encounter.id);
          expect(response.surveyId).toEqual(SYNDROMIC_SURVEILLANCE_SURVEY_ID);
        });

        it('rejects submitting for a user who cannot write discharges, and records nothing', async () => {
          const encounter = await createOpenEncounter();
          const encounterWriterApp = await baseApp.asNewRole([
            ['read', 'Encounter'],
            ['write', 'Encounter'],
          ]);

          const result = await submitDuringDischarge(encounterWriterApp, encounter.id);

          expect(result).toBeForbidden();
          expect(await findResponses(encounter.id)).toHaveLength(0);
        });

        it('rejects submitting while the form is unavailable', async () => {
          const encounter = await createOpenEncounter();
          await syndromicSurveillanceSurvey.update({ surveyType: SURVEY_TYPES.OBSOLETE });

          const result = await submitDuringDischarge(dischargeApp, encounter.id);

          expect(result).toHaveStatus(404);
          expect(await findResponses(encounter.id)).toHaveLength(0);
        });

        it('rejects submitting for an encounter that has already been discharged, and records nothing', async () => {
          const encounter = await createOpenEncounter();
          await encounter.update({ endDate: getCurrentDateTimeString() });

          const result = await submitDuringDischarge(dischargeApp, encounter.id);

          expect(result).toHaveRequestError();
          expect(await findResponses(encounter.id)).toHaveLength(0);
        });
      });
    });

    describe('document metadata', () => {
      it('should fail creating a document metadata if the encounter ID does not exist', async () => {
        const result = await app.post('/api/encounter/123456789/documentMetadata').send({
          name: 'test document',
          documentOwner: 'someone',
          note: 'some note',
        });
        expect(result).toHaveRequestError();
      });

      it('should create a document metadata', async () => {
        const encounter = await models.Encounter.create({
          ...(await createDummyEncounter(models)),
          patientId: patient.id,
        });

        // Mock function gets called inside api route
        uploadAttachment.mockImplementationOnce(req => ({
          metadata: { ...req.body },
          type: 'application/pdf',
          attachmentId: '123456789',
        }));

        const result = await app.post(`/api/encounter/${encounter.id}/documentMetadata`).send({
          name: 'test document',
          type: 'application/pdf',
          source: DOCUMENT_SOURCES.PATIENT_LETTER,
          documentOwner: 'someone',
          note: 'some note',
        });
        expect(result).toHaveSucceeded();
        expect(result.body.id).toBeTruthy();
        const metadata = await models.DocumentMetadata.findByPk(result.body.id);
        expect(metadata).toBeDefined();
        expect(uploadAttachment.mock.calls.length).toBe(1);
      });
    });

    describe('imaging request', () => {
      it('should get a list of imaging requests', async () => {
        // arrange
        const encounter = await models.Encounter.create({
          ...(await createDummyEncounter(models)),
          patientId: patient.id,
        });

        const imagingRequest = await models.ImagingRequest.create(
          fake(models.ImagingRequest, {
            patientId: patient.id,
            encounterId: encounter.id,
            requestedById: app.user.id,
            status: IMAGING_REQUEST_STATUS_TYPES.PENDING,
          }),
        );

        const areaRefData = await models.ReferenceData.create(
          fake(models.ReferenceData, { type: 'xRayImagingArea' }),
        );

        const area = await models.ImagingRequestArea.create(
          fake(models.ImagingRequestArea, {
            areaId: areaRefData.id,
            imagingRequestId: imagingRequest.id,
          }),
        );

        // act
        const result = await app.get(
          `/api/encounter/${encodeURIComponent(encounter.id)}/imagingRequests`,
        );

        // assert
        expect(result).toHaveSucceeded();
        expect(result.body).toMatchObject({
          count: 1,
          data: expect.any(Array),
        });
        const resultLabReq = result.body.data[0];
        expect(resultLabReq.areas).toEqual([
          expect.objectContaining({
            id: areaRefData.id,
            ImagingRequestArea: expect.objectContaining({ id: area.id }),
          }),
        ]);
      });

      it('should get a list of imaging requests ordered by joined column', async () => {
        // arrange

        const practictionerB = await models.User.create({ ...fakeUser(), displayName: 'B' });
        const practictionerA = await models.User.create({ ...fakeUser(), displayName: 'A' });
        const encounter = await models.Encounter.create({
          ...(await createDummyEncounter(models)),
          patientId: patient.id,
        });

        const imagingRequestB = await models.ImagingRequest.create(
          fake(models.ImagingRequest, {
            patientId: patient.id,
            encounterId: encounter.id,
            requestedById: practictionerB.id,
            status: IMAGING_REQUEST_STATUS_TYPES.PENDING,
          }),
        );

        const imagingRequestA = await models.ImagingRequest.create(
          fake(models.ImagingRequest, {
            patientId: patient.id,
            encounterId: encounter.id,
            requestedById: practictionerA.id,
            status: IMAGING_REQUEST_STATUS_TYPES.PENDING,
          }),
        );

        // act
        const result = await app.get(
          `/api/encounter/${encodeURIComponent(
            encounter.id,
          )}/imagingRequests?orderBy=requestedBy.displayName&order=asc`,
        );

        // assert
        expect(result).toHaveSucceeded();
        expect(result.body).toMatchObject({
          count: 2,
          data: [
            expect.objectContaining({ id: imagingRequestA.id }),
            expect.objectContaining({ id: imagingRequestB.id }),
          ],
        });
      });
    });

    describe('encounter history', () => {
      describe('single change', () => {
        it('should record an encounter history when an encounter is created', async () => {
          const result = await app.post('/api/encounter').send({
            ...(await createDummyEncounter(models)),
            patientId: patient.id,
          });

          expect(result).toHaveSucceeded();
          const encounter = await models.Encounter.findByPk(result.body.id);

          const encounterHistoryRecords = await models.EncounterHistory.findAll({
            where: {
              encounterId: encounter.id,
            },
          });

          expect(encounterHistoryRecords).toHaveLength(1);
          expect(encounterHistoryRecords[0]).toMatchObject({
            encounterId: encounter.id,
            departmentId: encounter.departmentId,
            locationId: encounter.locationId,
            examinerId: encounter.examinerId,
            encounterType: encounter.encounterType,
            actorId: user.id,
            date: encounter.startDate,
          });
        });

        it('should record an encounter history for a location change', async () => {
          const [oldLocation, newLocation] = await models.Location.findAll({ limit: 2 });
          const submittedTime = getCurrentDateTimeString();
          const result = await app.post('/api/encounter').send({
            ...(await createDummyEncounter(models)),
            patientId: patient.id,
            locationId: oldLocation.id,
          });

          expect(result).toHaveSucceeded();
          const encounter = await models.Encounter.findByPk(result.body.id);

          const updateResult = await app.put(`/api/encounter/${encounter.id}`).send({
            locationId: newLocation.id,
            submittedTime,
          });

          expect(updateResult).toHaveSucceeded();

          const encounterHistoryRecords = await models.EncounterHistory.findAll({
            where: {
              encounterId: encounter.id,
            },
          });

          expect(encounterHistoryRecords).toHaveLength(2);
          expect(encounterHistoryRecords[0]).toMatchObject({
            encounterId: encounter.id,
            departmentId: encounter.departmentId,
            locationId: oldLocation.id,
            examinerId: encounter.examinerId,
            encounterType: encounter.encounterType,
            actorId: user.id,
            date: encounter.startDate,
          });

          expect(encounterHistoryRecords[1]).toMatchObject({
            date: submittedTime,
            encounterId: encounter.id,
            departmentId: encounter.departmentId,
            locationId: newLocation.id,
            examinerId: encounter.examinerId,
            encounterType: encounter.encounterType,
            changeType: [EncounterChangeType.Location],
            actorId: user.id,
          });
        });

        it('should record an encounter history for a department change', async () => {
          const [oldDepartment, newDepartment] = await models.Department.findAll({ limit: 2 });
          const submittedTime = getCurrentDateTimeString();
          const result = await app.post('/api/encounter').send({
            ...(await createDummyEncounter(models)),
            patientId: patient.id,
            departmentId: oldDepartment.id,
          });

          expect(result).toHaveSucceeded();
          const encounter = await models.Encounter.findByPk(result.body.id);

          const updateResult = await app.put(`/api/encounter/${encounter.id}`).send({
            departmentId: newDepartment.id,
            submittedTime,
          });

          expect(updateResult).toHaveSucceeded();

          const encounterHistoryRecords = await models.EncounterHistory.findAll({
            where: {
              encounterId: encounter.id,
            },
          });

          expect(encounterHistoryRecords).toHaveLength(2);
          expect(encounterHistoryRecords[0]).toMatchObject({
            encounterId: encounter.id,
            departmentId: oldDepartment.id,
            locationId: encounter.locationId,
            examinerId: encounter.examinerId,
            encounterType: encounter.encounterType,
            actorId: user.id,
            date: encounter.startDate,
          });
          expect(encounterHistoryRecords[1]).toMatchObject({
            date: submittedTime,
            encounterId: encounter.id,
            departmentId: newDepartment.id,
            locationId: encounter.locationId,
            examinerId: encounter.examinerId,
            encounterType: encounter.encounterType,
            changeType: [EncounterChangeType.Department],
            actorId: user.id,
          });
        });

        it('should record an encounter history for a clinician change', async () => {
          const [oldClinician, newClinician] = await models.User.findAll({ limit: 2 });
          const submittedTime = getCurrentDateTimeString();

          const result = await app.post('/api/encounter').send({
            ...(await createDummyEncounter(models)),
            patientId: patient.id,
            examinerId: oldClinician.id,
          });

          expect(result).toHaveSucceeded();
          const encounter = await models.Encounter.findByPk(result.body.id);

          const updateResult = await app.put(`/api/encounter/${encounter.id}`).send({
            examinerId: newClinician.id,
            submittedTime,
          });

          expect(updateResult).toHaveSucceeded();

          const encounterHistoryRecords = await models.EncounterHistory.findAll({
            where: {
              encounterId: encounter.id,
            },
          });

          expect(encounterHistoryRecords).toHaveLength(2);
          expect(encounterHistoryRecords[0]).toMatchObject({
            encounterId: encounter.id,
            departmentId: encounter.departmentId,
            locationId: encounter.locationId,
            examinerId: oldClinician.id,
            encounterType: encounter.encounterType,
            actorId: user.id,
            date: encounter.startDate,
          });
          expect(encounterHistoryRecords[1]).toMatchObject({
            date: submittedTime,
            encounterId: encounter.id,
            departmentId: encounter.departmentId,
            locationId: encounter.locationId,
            examinerId: newClinician.id,
            encounterType: encounter.encounterType,
            changeType: [EncounterChangeType.Examiner],
            actorId: user.id,
          });
        });

        it('should record an encounter history for an encounter type change', async () => {
          const oldEncounterType = 'admission';
          const newEncounterType = 'clinic';
          const submittedTime = getCurrentDateTimeString();

          const result = await app.post('/api/encounter').send({
            ...(await createDummyEncounter(models)),
            patientId: patient.id,
            encounterType: oldEncounterType,
          });

          expect(result).toHaveSucceeded();
          const encounter = await models.Encounter.findByPk(result.body.id);

          const updateResult = await app.put(`/api/encounter/${encounter.id}`).send({
            encounterType: newEncounterType,
            submittedTime,
          });

          expect(updateResult).toHaveSucceeded();

          const encounterHistoryRecords = await models.EncounterHistory.findAll({
            where: {
              encounterId: encounter.id,
            },
          });

          expect(encounterHistoryRecords).toHaveLength(2);
          expect(encounterHistoryRecords[0]).toMatchObject({
            encounterId: encounter.id,
            departmentId: encounter.departmentId,
            locationId: encounter.locationId,
            examinerId: encounter.examinerId,
            encounterType: oldEncounterType,
            actorId: user.id,
            date: encounter.startDate,
          });
          expect(encounterHistoryRecords[1]).toMatchObject({
            date: submittedTime,
            encounterId: encounter.id,
            departmentId: encounter.departmentId,
            locationId: encounter.locationId,
            examinerId: encounter.examinerId,
            encounterType: newEncounterType,
            changeType: [EncounterChangeType.EncounterType],
            actorId: user.id,
          });
        });
      });

      describe('multiple changes', () => {
        it('should record an encounter history for mixed changes', async () => {
          const [oldLocation, newLocation] = await models.Location.findAll({ limit: 2 });
          const [oldDepartment, newDepartment] = await models.Department.findAll({ limit: 2 });
          const [oldClinician, newClinician] = await models.User.findAll({ limit: 2 });

          const result = await app.post('/api/encounter').send({
            ...(await createDummyEncounter(models)),
            patientId: patient.id,
            examinerId: oldClinician.id,
            locationId: oldLocation.id,
            departmentId: oldDepartment.id,
          });

          expect(result).toHaveSucceeded();
          const encounter = await models.Encounter.findByPk(result.body.id);

          const locationChangeSubmittedTime = getCurrentDateTimeString();

          const updateResult = await app.put(`/api/encounter/${encounter.id}`).send({
            locationId: newLocation.id,
            submittedTime: locationChangeSubmittedTime,
          });
          expect(updateResult).toHaveSucceeded();

          let encounterHistoryRecords = await models.EncounterHistory.findAll({
            where: {
              encounterId: encounter.id,
            },
            order: [['date', 'ASC']],
          });

          expect(encounterHistoryRecords).toHaveLength(2);
          expect(encounterHistoryRecords[0]).toMatchObject({
            encounterId: encounter.id,
            departmentId: encounter.departmentId,
            locationId: oldLocation.id,
            examinerId: encounter.examinerId,
            encounterType: encounter.encounterType,
            date: encounter.startDate,
          });
          expect(encounterHistoryRecords[1]).toMatchObject({
            date: locationChangeSubmittedTime,
            encounterId: encounter.id,
            departmentId: encounter.departmentId,
            locationId: newLocation.id,
            examinerId: encounter.examinerId,
            encounterType: encounter.encounterType,
          });

          const departmentChangeSubmittedTime = getCurrentDateTimeString();
          const updateResult2 = await app.put(`/api/encounter/${encounter.id}`).send({
            departmentId: newDepartment.id,
            submittedTime: departmentChangeSubmittedTime,
          });

          expect(updateResult2).toHaveSucceeded();

          encounterHistoryRecords = await models.EncounterHistory.findAll({
            where: {
              encounterId: encounter.id,
            },
            order: [['date', 'ASC']],
          });

          expect(encounterHistoryRecords).toHaveLength(3);
          expect(encounterHistoryRecords[0]).toMatchObject({
            encounterId: encounter.id,
            departmentId: encounter.departmentId,
            locationId: encounter.locationId,
            examinerId: encounter.examinerId,
            encounterType: encounter.encounterType,
            actorId: user.id,
            date: encounter.startDate,
          });
          expect(encounterHistoryRecords[1]).toMatchObject({
            date: locationChangeSubmittedTime,
            encounterId: encounter.id,
            departmentId: encounter.departmentId,
            locationId: newLocation.id,
            examinerId: encounter.examinerId,
            encounterType: encounter.encounterType,
            actorId: user.id,
            changeType: [EncounterChangeType.Location],
          });
          expect(encounterHistoryRecords[2]).toMatchObject({
            date: departmentChangeSubmittedTime,
            encounterId: encounter.id,
            departmentId: newDepartment.id,
            locationId: newLocation.id,
            examinerId: encounter.examinerId,
            encounterType: encounter.encounterType,
            actorId: user.id,
            changeType: [EncounterChangeType.Department],
          });

          const clinicianChangeSubmittedTime = getCurrentDateTimeString();
          const updateResult3 = await app.put(`/api/encounter/${encounter.id}`).send({
            examinerId: newClinician.id,
            submittedTime: clinicianChangeSubmittedTime,
          });

          expect(updateResult3).toHaveSucceeded();

          encounterHistoryRecords = await models.EncounterHistory.findAll({
            where: {
              encounterId: encounter.id,
            },
            order: [['date', 'ASC']],
          });

          expect(encounterHistoryRecords).toHaveLength(4);
          expect(encounterHistoryRecords[0]).toMatchObject({
            encounterId: encounter.id,
            departmentId: encounter.departmentId,
            locationId: encounter.locationId,
            examinerId: encounter.examinerId,
            encounterType: encounter.encounterType,
            actorId: user.id,
            date: encounter.startDate,
          });
          expect(encounterHistoryRecords[1]).toMatchObject({
            date: locationChangeSubmittedTime,
            encounterId: encounter.id,
            departmentId: encounter.departmentId,
            locationId: newLocation.id,
            examinerId: encounter.examinerId,
            encounterType: encounter.encounterType,
            actorId: user.id,
            changeType: [EncounterChangeType.Location],
          });
          expect(encounterHistoryRecords[2]).toMatchObject({
            date: departmentChangeSubmittedTime,
            encounterId: encounter.id,
            departmentId: newDepartment.id,
            locationId: newLocation.id,
            examinerId: encounter.examinerId,
            encounterType: encounter.encounterType,
            actorId: user.id,
            changeType: [EncounterChangeType.Department],
          });
          expect(encounterHistoryRecords[3]).toMatchObject({
            date: clinicianChangeSubmittedTime,
            encounterId: encounter.id,
            departmentId: newDepartment.id,
            locationId: newLocation.id,
            examinerId: newClinician.id,
            encounterType: encounter.encounterType,
            actorId: user.id,
            changeType: [EncounterChangeType.Examiner],
          });
        });
      });
    });

    test.todo('should record a note');
    test.todo('should update a note');

    describe('Planned location move', () => {
      it('Adding a planned location should also add a planned location time', async () => {
        const [location, plannedLocation] = await models.Location.findAll({ limit: 2 });
        const submittedTime = getCurrentDateTimeString();
        const encounter = await models.Encounter.create({
          ...(await createDummyEncounter(models)),
          patientId: patient.id,
          locationId: location.id,
        });

        const result = await app.put(`/api/encounter/${encounter.id}`).send({
          plannedLocationId: plannedLocation.id,
          submittedTime,
        });
        expect(result).toHaveSucceeded();

        const updatedEncounter = await models.Encounter.findByPk(encounter.id);
        expect(updatedEncounter.plannedLocationId).toEqual(plannedLocation.id);
        expect(updatedEncounter.plannedLocationStartTime).toEqual(submittedTime);
      });
      it('Clearing a planned location should also clear the planned location time', async () => {
        const [location, plannedLocation] = await models.Location.findAll({ limit: 2 });
        const encounter = await models.Encounter.create({
          ...(await createDummyEncounter(models)),
          patientId: patient.id,
          locationId: location.id,
          plannedLocationId: plannedLocation.id,
          submittedTime: getCurrentDateTimeString(),
        });

        const result = await app.put(`/api/encounter/${encounter.id}`).send({
          plannedLocationId: null,
        });
        expect(result).toHaveSucceeded();

        const updatedEncounter = await models.Encounter.findByPk(encounter.id);
        expect(updatedEncounter.plannedLocationId).toBe(null);
        expect(updatedEncounter.plannedLocationStartTime).toBe(null);
      });
      it('Updating the location should also clear the planned location info', async () => {
        const [location, plannedLocation] = await models.Location.findAll({ limit: 2 });
        const encounter = await models.Encounter.create({
          ...(await createDummyEncounter(models)),
          patientId: patient.id,
          locationId: location.id,
          plannedLocationId: plannedLocation.id,
          submittedTime: getCurrentDateTimeString(),
        });

        const result = await app.put(`/api/encounter/${encounter.id}`).send({
          locationId: plannedLocation.id,
        });
        expect(result).toHaveSucceeded();

        const updatedEncounter = await models.Encounter.findByPk(encounter.id);
        expect(updatedEncounter.locationId).toEqual(plannedLocation.id);
        expect(updatedEncounter.plannedLocationId).toBe(null);
        expect(updatedEncounter.plannedLocationStartTime).toBe(null);
      });
    });
  });
});
