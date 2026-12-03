import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  createDummyEncounter,
  createDummyPatient,
  randomReferenceData,
  randomReferenceId,
} from '@tamanu/database/demoData/patients';
import {
  createLabTestTypes,
  randomDate,
  randomLabRequest,
  randomSensitiveLabRequest,
} from '@tamanu/database/demoData';
import { PATIENT_FIELD_DEFINITION_TYPES } from '@tamanu/constants/patientFields';
import { LAB_REQUEST_STATUSES } from '@tamanu/constants';
import { fake } from '@tamanu/fake-data/fake';
import { disableHardcodedPermissionsForSuite } from '@tamanu/shared/test-helpers';

import { createTestContext } from '../utilities';
import { setupSurvey } from '../setupSurvey';

describe('Patient relations', () => {
  let app = null;
  let baseApp = null;
  let models = null;
  let ctx;

  beforeAll(async () => {
    ctx = await createTestContext();
    baseApp = ctx.baseApp;
    models = ctx.models;
    app = await baseApp.asRole('practitioner');
  });
  afterAll(() => ctx.close());

  describe('programResponses', () => {
    disableHardcodedPermissionsForSuite();

    let permissionApp;

    it('should return empty list if no programResponses', async () => {
      const patient = await models.Patient.create(await createDummyPatient(models));

      const permissions = [
        ['read', 'Patient'],
        ['list', 'SurveyResponse'],
      ];

      permissionApp = await baseApp.asNewRole(permissions);

      const response = await permissionApp.get(`/api/patient/${patient.id}/programResponses`);
      expect(response.body).toEqual({ count: 0, data: [] });
    });

    it('should return list of programResponses', async () => {
      const { patient, survey } = await setupSurvey({
        models,
        surveyName: 'test-survey-name',
      });

      const permissions = [
        ['read', 'Patient'],
        ['list', 'SurveyResponse'],
        ['read', 'Survey', survey.id],
      ];

      permissionApp = await baseApp.asNewRole(permissions);

      const response = await permissionApp.get(`/api/patient/${patient.id}/programResponses`);
      expect(response).toHaveSucceeded();
      expect(response.body.count).toEqual(1);
      expect(response.body.data).toHaveLength(1);
      expect(response.body.data[0].surveyName).toEqual('test-survey-name');
    });

    it('should order by endTime asc by default', async () => {
      const { patient, survey: survey1 } = await setupSurvey({
        models,
        endTime: '2019-01-01 00:00:00',
        surveyName: 'survey-1',
      });
      const { survey: survey2 } = await setupSurvey({
        models,
        endTime: '2019-01-03 00:00:00',
        patientId: patient.id,
        surveyName: 'survey-2',
      });
      const { survey: survey3 } = await setupSurvey({
        models,
        endTime: '2019-01-02 00:00:00',
        patientId: patient.id,
        surveyName: 'survey-3',
      });

      const permissions = [
        ['read', 'Patient'],
        ['list', 'SurveyResponse'],
        ['read', 'Survey', survey1.id],
        ['read', 'Survey', survey2.id],
        ['read', 'Survey', survey3.id],
      ];

      permissionApp = await baseApp.asNewRole(permissions);

      const response = await permissionApp.get(`/api/patient/${patient.id}/programResponses`);
      expect(response).toHaveSucceeded();
      expect(response.body.count).toEqual(3);
      expect(response.body.data).toHaveLength(3);
      expect(response.body.data.map(x => x.endTime)).toEqual([
        '2019-01-01 00:00:00',
        '2019-01-02 00:00:00',
        '2019-01-03 00:00:00',
      ]);
    });

    it('should order using query when provided', async () => {
      const { patient, survey: survey1 } = await setupSurvey({
        models,
        surveyName: 'survey-a',
      });

      const { survey: survey2 } = await setupSurvey({
        models,
        surveyName: 'survey-b',
        patientId: patient.id,
      });
      const { survey: survey3 } = await setupSurvey({
        models,
        surveyName: 'survey-c',
        patientId: patient.id,
      });

      const permissions = [
        ['read', 'Patient'],
        ['list', 'SurveyResponse'],
        ['read', 'Survey', survey1.id],
        ['read', 'Survey', survey2.id],
        ['read', 'Survey', survey3.id],
      ];

      permissionApp = await baseApp.asNewRole(permissions);

      const response = await permissionApp.get(
        `/api/patient/${patient.id}/programResponses?orderBy=surveyName&order=asc`,
      );
      expect(response).toHaveSucceeded();
      expect(response.body.count).toEqual(3);
      expect(response.body.data).toHaveLength(3);
      expect(response.body.data.map(x => x.surveyName)).toEqual([
        'survey-a',
        'survey-b',
        'survey-c',
      ]);
    });

    it('should return only permitted survey responses', async () => {
      const { patient, survey: survey1 } = await setupSurvey({
        models,
        surveyName: 'survey-d',
      });

      await setupSurvey({
        models,
        surveyName: 'survey-e',
        patientId: patient.id,
      });
      await setupSurvey({
        models,
        surveyName: 'survey-f',
        patientId: patient.id,
      });

      const permissions = [
        ['read', 'Patient'],
        ['list', 'SurveyResponse'],
        ['read', 'Survey', survey1.id],
      ];

      permissionApp = await baseApp.asNewRole(permissions);

      const response = await permissionApp.get(
        `/api/patient/${patient.id}/programResponses?orderBy=surveyName&order=asc`,
      );
      expect(response).toHaveSucceeded();
      expect(response.body.count).toEqual(1);
      expect(response.body.data).toHaveLength(1);
      expect(response.body.data.map(x => x.surveyName)).toEqual(['survey-d']);
    });

    it('should filter by procedureId when provided', async () => {
      const { patient, survey, surveyResponse } = await setupSurvey({
        models,
        surveyName: 'procedure-survey',
      });

      const procedure = await models.Procedure.create({
        ...fake(models.Procedure),
        encounterId: surveyResponse.encounterId,
      });

      await models.ProcedureSurveyResponse.create({
        procedureId: procedure.id,
        surveyResponseId: surveyResponse.id,
      });

      // Create another survey response not linked to the procedure
      const { survey: survey2 } = await setupSurvey({
        models,
        surveyName: 'non-procedure-survey',
        patientId: patient.id,
      });

      const permissions = [
        ['read', 'Patient'],
        ['list', 'SurveyResponse'],
        ['read', 'Survey', survey.id],
        ['read', 'Survey', survey2.id],
      ];

      permissionApp = await baseApp.asNewRole(permissions);

      // Test without procedureId filter - should return unlinked survey
      const responseWithoutFilter = await permissionApp.get(
        `/api/patient/${patient.id}/programResponses`,
      );
      expect(responseWithoutFilter).toHaveSucceeded();
      expect(responseWithoutFilter.body.count).toEqual(1);
      expect(responseWithoutFilter.body.data[0].surveyName).toEqual('non-procedure-survey');

      // Test with procedureId filter - should return only the procedure-linked response
      const responseWithFilter = await permissionApp.get(
        `/api/patient/${patient.id}/programResponses?procedureId=${procedure.id}`,
      );
      expect(responseWithFilter).toHaveSucceeded();
      expect(responseWithFilter.body.count).toEqual(1);
      expect(responseWithFilter.body.data).toHaveLength(1);
      expect(responseWithFilter.body.data[0].surveyName).toEqual('procedure-survey');
    });

    it('should return empty list when filtering by non-existent procedureId', async () => {
      const { patient, survey } = await setupSurvey({
        models,
        surveyName: 'test-survey',
      });

      const permissions = [
        ['read', 'Patient'],
        ['list', 'SurveyResponse'],
        ['read', 'Survey', survey.id],
      ];

      permissionApp = await baseApp.asNewRole(permissions);

      const nonExistentProcedureId = 'non-existent-id';
      const response = await permissionApp.get(
        `/api/patient/${patient.id}/programResponses?procedureId=${nonExistentProcedureId}`,
      );
      expect(response).toHaveSucceeded();
      expect(response.body.count).toEqual(0);
      expect(response.body.data).toHaveLength(0);
    });

    it('should handle multiple procedures with survey responses', async () => {
      const {
        patient,
        survey: survey1,
        surveyResponse: surveyResponse1,
      } = await setupSurvey({
        models,
        surveyName: 'procedure-survey-1',
      });

      const { survey: survey2, surveyResponse: surveyResponse2 } = await setupSurvey({
        models,
        surveyName: 'procedure-survey-2',
        patientId: patient.id,
      });

      // Create two procedures
      const procedure1 = await models.Procedure.create({
        ...fake(models.Procedure),
        encounterId: surveyResponse1.encounterId,
      });

      const procedure2 = await models.Procedure.create({
        ...fake(models.Procedure),
        encounterId: surveyResponse2.encounterId,
      });

      // Link each survey response to a different procedure
      await models.ProcedureSurveyResponse.create({
        procedureId: procedure1.id,
        surveyResponseId: surveyResponse1.id,
      });

      await models.ProcedureSurveyResponse.create({
        procedureId: procedure2.id,
        surveyResponseId: surveyResponse2.id,
      });

      const permissions = [
        ['read', 'Patient'],
        ['list', 'SurveyResponse'],
        ['read', 'Survey', survey1.id],
        ['read', 'Survey', survey2.id],
      ];

      permissionApp = await baseApp.asNewRole(permissions);

      // Test filtering by first procedure
      const responseForProcedure1 = await permissionApp.get(
        `/api/patient/${patient.id}/programResponses?procedureId=${procedure1.id}`,
      );
      expect(responseForProcedure1).toHaveSucceeded();
      expect(responseForProcedure1.body.count).toEqual(1);
      expect(responseForProcedure1.body.data[0].surveyName).toEqual('procedure-survey-1');

      // Test filtering by second procedure
      const responseForProcedure2 = await permissionApp.get(
        `/api/patient/${patient.id}/programResponses?procedureId=${procedure2.id}`,
      );
      expect(responseForProcedure2).toHaveSucceeded();
      expect(responseForProcedure2.body.count).toEqual(1);
      expect(responseForProcedure2.body.data[0].surveyName).toEqual('procedure-survey-2');
    });
  });

  describe('referrals', () => {
    disableHardcodedPermissionsForSuite();

    let permissionApp;

    it('should return empty list if no referrals', async () => {
      const permissions = [
        ['read', 'Patient'],
        ['list', 'SurveyResponse'],
      ];

      permissionApp = await baseApp.asNewRole(permissions);

      const patient = await models.Patient.create(await createDummyPatient(models));
      const findAllSpy = vi.spyOn(models.Referral, 'findAll');

      const response = await permissionApp.get(`/api/patient/${patient.id}/referrals`);

      expect(response).toHaveSucceeded();
      expect(response.body).toEqual({ count: 0, data: [] });
      expect(findAllSpy).not.toHaveBeenCalled();
      findAllSpy.mockRestore();
    });

    it('should return list of referrals', async () => {
      const { patient, referral, survey } = await setupSurvey({ models, withReferral: true });
      const permissions = [
        ['read', 'Patient'],
        ['list', 'SurveyResponse'],
        ['read', 'Survey', survey.id],
      ];

      permissionApp = await baseApp.asNewRole(permissions);

      const response = await permissionApp.get(`/api/patient/${patient.id}/referrals`);
      expect(response).toHaveSucceeded();
      expect(response.body.count).toEqual(1);
      expect(response.body.data).toHaveLength(1);
      expect(response.body.data[0].id).toEqual(referral.id);
    });
    it('should return submissionDate', async () => {
      const { patient, surveyResponseAnswer, survey, referral } = await setupSurvey({
        models,
        withReferral: true,
        submissionDate: '2020-01-01',
      });

      const permissions = [
        ['read', 'Patient'],
        ['list', 'SurveyResponse'],
        ['read', 'Survey', survey.id],
      ];

      permissionApp = await baseApp.asNewRole(permissions);

      const response = await permissionApp.get(`/api/patient/${patient.id}/referrals`);
      expect(response).toHaveSucceeded();
      expect(response.body.count).toEqual(1);
      expect(response.body.data).toHaveLength(1);
      expect(response.body.data[0].id).toEqual(referral.id);
      expect(response.body.data[0].surveyResponse.submissionDate).toEqual(
        surveyResponseAnswer.body,
      );
    });
    it('should use endTime if no SubmissionDate answer', async () => {
      const { patient, surveyResponse, survey, referral } = await setupSurvey({
        models,
        withReferral: true,
      });

      const permissions = [
        ['read', 'Patient'],
        ['list', 'SurveyResponse'],
        ['read', 'Survey', survey.id],
      ];

      permissionApp = await baseApp.asNewRole(permissions);

      const response = await permissionApp.get(`/api/patient/${patient.id}/referrals`);
      expect(response).toHaveSucceeded();
      expect(response.body.count).toEqual(1);
      expect(response.body.data).toHaveLength(1);
      expect(response.body.data[0].id).toEqual(referral.id);
      expect(response.body.data[0].surveyResponse.submissionDate).toEqual(surveyResponse.endTime);
    });
    it('should order by submissionDate asc by default', async () => {
      const { patient, survey: survey1 } = await setupSurvey({
        models,
        withReferral: true,
        submissionDate: '2019-01-01',
      });

      const { survey: survey2 } = await setupSurvey({
        models,
        withReferral: true,
        submissionDate: '2019-01-03',
        patientId: patient.id,
      });
      const { survey: survey3 } = await setupSurvey({
        models,
        withReferral: true,
        submissionDate: '2019-01-02',
        patientId: patient.id,
      });

      const permissions = [
        ['read', 'Patient'],
        ['list', 'SurveyResponse'],
        ['read', 'Survey', survey1.id],
        ['read', 'Survey', survey2.id],
        ['read', 'Survey', survey3.id],
      ];

      permissionApp = await baseApp.asNewRole(permissions);

      const response = await permissionApp.get(`/api/patient/${patient.id}/referrals`);
      expect(response).toHaveSucceeded();
      expect(response.body.count).toEqual(3);
      expect(response.body.data).toHaveLength(3);
      expect(response.body.data.map(x => x.surveyResponse.submissionDate)).toEqual([
        '2019-01-01',
        '2019-01-02',
        '2019-01-03',
      ]);
    });
    it('should order by referralType survey name', async () => {
      const { patient, survey: survey1 } = await setupSurvey({
        models,
        withReferral: true,
        surveyName: 'name-c',
      });
      const { survey: survey2 } = await setupSurvey({
        models,
        withReferral: true,
        surveyName: 'name-a',
        patientId: patient.id,
      });
      const { survey: survey3 } = await setupSurvey({
        models,
        withReferral: true,
        surveyName: 'name-b',
        patientId: patient.id,
      });

      const permissions = [
        ['read', 'Patient'],
        ['list', 'SurveyResponse'],
        ['read', 'Survey', survey1.id],
        ['read', 'Survey', survey2.id],
        ['read', 'Survey', survey3.id],
      ];

      permissionApp = await baseApp.asNewRole(permissions);

      const response = await permissionApp.get(
        `/api/patient/${patient.id}/referrals?orderBy=referralType&order=asc`,
      );
      expect(response).toHaveSucceeded();
      expect(response.body.count).toEqual(3);
      expect(response.body.data).toHaveLength(3);
      expect(response.body.data.map(x => x.surveyResponse.survey.name)).toEqual([
        'name-a',
        'name-b',
        'name-c',
      ]);
    });

    it('should return only permitted referrals', async () => {
      const { patient, survey: survey1 } = await setupSurvey({
        models,
        withReferral: true,
        surveyName: 'name-a',
      });
      const { survey: survey2 } = await setupSurvey({
        models,
        withReferral: true,
        surveyName: 'name-b',
        patientId: patient.id,
      });
      await setupSurvey({
        models,
        withReferral: true,
        surveyName: 'name-c',
        patientId: patient.id,
      });

      const permissions = [
        ['read', 'Patient'],
        ['list', 'SurveyResponse'],
        ['read', 'Survey', survey1.id],
        ['read', 'Survey', survey2.id], // no survey3 so results shouldn't contain survey3
      ];

      permissionApp = await baseApp.asNewRole(permissions);

      const response = await permissionApp.get(
        `/api/patient/${patient.id}/referrals?orderBy=referralType&order=asc`,
      );

      expect(response).toHaveSucceeded();
      expect(response.body.count).toEqual(2);
      expect(response.body.data).toHaveLength(2);
      expect(response.body.data.map(x => x.surveyResponse.survey.name)).toEqual([
        'name-a',
        'name-b',
      ]);
    });
  });

  describe('issues', () => {
    it('should get an empty list of patient issues', async () => {
      const patient = await models.Patient.create(await createDummyPatient(models));

      const result = await app.get(`/api/patient/${patient.id}/issues`);
      expect(result).toHaveSucceeded();
      expect(result.body.count).toEqual(0);
    });

    it('should get a list of patient issues', async () => {
      const patient = await models.Patient.create(await createDummyPatient(models));
      const otherPatient = await models.Patient.create(await createDummyPatient(models));

      await models.PatientIssue.create({
        patientId: patient.id,
        note: 'include',
        type: 'issue',
      });
      await models.PatientIssue.create({
        patientId: patient.id,
        note: 'include 2',
        type: 'issue',
      });
      await models.PatientIssue.create({
        patientId: otherPatient.id,
        note: 'fail',
        type: 'issue',
      });

      const result = await app.get(`/api/patient/${patient.id}/issues`);
      expect(result).toHaveSucceeded();
      expect(result.body.count).toEqual(2);
      expect(result.body.data.every(x => x.note.includes('include'))).toEqual(true);
    });
  });

  describe('allergies', () => {
    it('should get an empty list of patient allergies', async () => {
      const patient = await models.Patient.create(await createDummyPatient(models));

      const result = await app.get(`/api/patient/${patient.id}/allergies`);
      expect(result).toHaveSucceeded();
      expect(result.body.count).toEqual(0);
    });

    it('should get a list of patient allergies', async () => {
      const patient = await models.Patient.create(await createDummyPatient(models));
      const otherPatient = await models.Patient.create(await createDummyPatient(models));

      await models.PatientAllergy.create({
        allergyId: await randomReferenceId(models, 'allergy'),
        patientId: patient.id,
        note: 'include',
      });
      await models.PatientAllergy.create({
        allergyId: await randomReferenceId(models, 'allergy'),
        patientId: patient.id,
        note: 'include 2',
      });
      await models.PatientAllergy.create({
        allergyId: await randomReferenceId(models, 'allergy'),
        patientId: otherPatient.id,
        note: 'fail',
      });

      const result = await app.get(`/api/patient/${patient.id}/allergies`);
      expect(result).toHaveSucceeded();
      expect(result.body.count).toEqual(2);
      expect(result.body.data.every(x => x.note.includes('include'))).toEqual(true);
    });

    it('should include reference data', async () => {
      const patient = await models.Patient.create(await createDummyPatient(models));

      await models.PatientAllergy.create({
        allergyId: await randomReferenceId(models, 'allergy'),
        patientId: patient.id,
      });

      const result = await app.get(`/api/patient/${patient.id}/allergies`);
      expect(result).toHaveSucceeded();
      expect(result.body.data[0].allergy).toHaveProperty('name');
    });
  });

  describe('family history', () => {
    it('should get an empty list of history items', async () => {
      const patient = await models.Patient.create(await createDummyPatient(models));

      const result = await app.get(`/api/patient/${patient.id}/familyHistory`);
      expect(result).toHaveSucceeded();
      expect(result.body.count).toEqual(0);
    });

    it('should get a list of patient history items', async () => {
      const patient = await models.Patient.create(await createDummyPatient(models));
      const otherPatient = await models.Patient.create(await createDummyPatient(models));

      await models.PatientFamilyHistory.create({
        diagnosisId: await randomReferenceId(models, 'diagnosis'),
        patientId: patient.id,
        note: 'include',
      });
      await models.PatientFamilyHistory.create({
        diagnosisId: await randomReferenceId(models, 'diagnosis'),
        patientId: patient.id,
        note: 'include 2',
      });
      await models.PatientFamilyHistory.create({
        diagnosisId: await randomReferenceId(models, 'diagnosis'),
        patientId: otherPatient.id,
        note: 'fail',
      });

      const result = await app.get(`/api/patient/${patient.id}/familyHistory`);
      expect(result).toHaveSucceeded();
      expect(result.body.count).toEqual(2);
      expect(result.body.data.every(x => x.note.includes('include'))).toEqual(true);
    });

    it('should include reference data', async () => {
      const patient = await models.Patient.create(await createDummyPatient(models));

      await models.PatientFamilyHistory.create({
        diagnosisId: await randomReferenceId(models, 'diagnosis'),
        patientId: patient.id,
      });

      const result = await app.get(`/api/patient/${patient.id}/familyHistory`);
      expect(result).toHaveSucceeded();
      expect(result.body.data[0].diagnosis).toHaveProperty('name');
    });
  });

  describe('conditions', () => {
    it('should get an empty list of conditions', async () => {
      const patient = await models.Patient.create(await createDummyPatient(models));

      const result = await app.get(`/api/patient/${patient.id}/conditions`);
      expect(result).toHaveSucceeded();
      expect(result.body.count).toEqual(0);
    });

    it('should get a list of patient conditions', async () => {
      const patient = await models.Patient.create(await createDummyPatient(models));
      const otherPatient = await models.Patient.create(await createDummyPatient(models));

      await models.PatientCondition.create({
        conditionId: await randomReferenceId(models, 'diagnosis'),
        patientId: patient.id,
        note: 'include',
      });
      await models.PatientCondition.create({
        conditionId: await randomReferenceId(models, 'diagnosis'),
        patientId: patient.id,
        note: 'include 2',
      });
      await models.PatientCondition.create({
        conditionId: await randomReferenceId(models, 'diagnosis'),
        patientId: otherPatient.id,
        note: 'fail',
      });

      const result = await app.get(`/api/patient/${patient.id}/conditions`);
      expect(result).toHaveSucceeded();
      expect(result.body.count).toEqual(2);
      expect(result.body.data.every(x => x.note.includes('include'))).toEqual(true);
    });

    it('should include reference data', async () => {
      const patient = await models.Patient.create(await createDummyPatient(models));

      await models.PatientCondition.create({
        conditionId: await randomReferenceId(models, 'diagnosis'),
        patientId: patient.id,
      });

      const result = await app.get(`/api/patient/${patient.id}/conditions`);
      expect(result).toHaveSucceeded();
      expect(result.body.data[0].condition).toHaveProperty('name');
    });
  });

  describe('secondary IDs', () => {
    it('should get an empty list of patient secondary IDs', async () => {
      const patient = await models.Patient.create(await createDummyPatient(models));

      const result = await app.get(`/api/patient/${patient.id}/secondaryId`);
      expect(result).toHaveSucceeded();
      expect(result.body.count).toEqual(0);
    });

    it('should get a list of patient secondary IDs', async () => {
      const patient = await models.Patient.create(await createDummyPatient(models));
      const otherPatient = await models.Patient.create(await createDummyPatient(models));
      const secondaryIdType = await randomReferenceId(models, 'secondaryIdType');

      await models.PatientSecondaryId.create({
        value: 'ABCDEFG',
        visibilityStatus: 'historical',
        typeId: secondaryIdType,
        patientId: patient.id,
      });
      await models.PatientSecondaryId.create({
        value: 'HIJKLMN',
        visibilityStatus: 'current',
        typeId: secondaryIdType,
        patientId: patient.id,
      });
      await models.PatientSecondaryId.create({
        value: 'OPQRSTU',
        visibilityStatus: 'current',
        typeId: secondaryIdType,
        patientId: otherPatient.id,
      });

      const result = await app.get(`/api/patient/${patient.id}/secondaryId`);
      expect(result).toHaveSucceeded();
      expect(result.body.count).toEqual(2);
    });

    it('should create a new secondary ID', async () => {
      const patient = await models.Patient.create(await createDummyPatient(models));
      const idValue = '12345678910';
      const result = await app.post(`/api/patient/${patient.id}/secondaryId`).send({
        value: idValue,
        visibilityStatus: 'current',
        typeId: await randomReferenceId(models, 'secondaryIdType'),
        patientId: patient.id,
      });
      expect(result).toHaveSucceeded();
      expect(result.body.value).toBe(idValue);
    });

    it('should edit a secondary ID', async () => {
      const patient = await models.Patient.create(await createDummyPatient(models));
      const secondaryId = await models.PatientSecondaryId.create({
        value: '987654321',
        visibilityStatus: 'current',
        typeId: await randomReferenceId(models, 'secondaryIdType'),
        patientId: patient.id,
      });
      const newVisibilityStatus = 'historical';
      const result = await app
        .put(`/api/patient/${patient.id}/secondaryId/${secondaryId.id}`)
        .send({
          visibilityStatus: newVisibilityStatus,
        });
      expect(result).toHaveSucceeded();
      expect(result.body.visibilityStatus).toBe(newVisibilityStatus);
    });
  });

  describe('fields', () => {
    it('should get a map of definitionIds to values', async () => {
      // Arrange
      const { Patient, PatientFieldDefinitionCategory, PatientFieldDefinition, PatientFieldValue } =
        models;

      const category1 = await PatientFieldDefinitionCategory.create({
        name: 'Test Category 1',
      });
      await PatientFieldDefinitionCategory.create({
        name: 'Test Category 2 (empty)',
      });
      const definition1 = await PatientFieldDefinition.create({
        name: 'Test Field 1',
        fieldType: PATIENT_FIELD_DEFINITION_TYPES.STRING,
        categoryId: category1.id,
        options: ['Expected', 'Unexpected', 'Other'],
      });

      const patient = await Patient.create(await createDummyPatient(models));
      await PatientFieldValue.create({
        value: 'Expected',
        definitionId: definition1.id,
        patientId: patient.id,
      });

      const otherPatient = await Patient.create(await createDummyPatient(models));
      await PatientFieldValue.create({
        value: 'Other',
        definitionId: definition1.id,
        patientId: otherPatient.id,
      });

      // Act
      const result = await app.get(`/api/patient/${patient.id}/fields`);

      // Assert
      expect(result).toHaveSucceeded();
      expect(result.body.data).toMatchObject({
        [definition1.id]: 'Expected',
      });
    });

    it('should get field categories and definitions', async () => {
      // Arrange
      const { PatientFieldDefinitionCategory, PatientFieldDefinition } = models;
      await Promise.all([
        PatientFieldDefinitionCategory.truncate({ cascade: true }),
        PatientFieldDefinition.truncate({ cascade: true }),
      ]);
      const category1 = await PatientFieldDefinitionCategory.create({
        name: 'Test Category 1',
      });
      await PatientFieldDefinitionCategory.create({
        name: 'Test Category 2 (empty)',
      });
      const definition1 = await PatientFieldDefinition.create({
        name: 'Test Field 1',
        fieldType: PATIENT_FIELD_DEFINITION_TYPES.STRING,
        categoryId: category1.id,
        options: ['a', 'b', 'c'],
      });

      // Act
      const result = await app.get(`/api/patientFieldDefinition`);

      // Assert
      expect(result).toHaveSucceeded();
      expect(result.body.data).toHaveLength(1);
      expect(result.body.data[0]).toEqual({
        definitionId: definition1.id,
        name: 'Test Field 1',
        categoryId: category1.id,
        category: 'Test Category 1',
        fieldType: 'string',
        options: ['a', 'b', 'c'],
      });
    });
  });

  describe('labTests', () => {
    let labTestsPatient = null;
    let labTestTypes = [];
    let randomCategory = null;
    const publishedLabTests = [];
    const unpublishedLabTests = [];
    const repeatEntryCount = 5;

    beforeAll(async () => {
      labTestsPatient = await models.Patient.create(await createDummyPatient(models));
      randomCategory = await randomReferenceData(models, 'labTestCategory');
      // Ensure the selected category has at least one test type associated with it
      await models.LabTestType.create({
        ...fake(models.LabTestType),
        labTestCategoryId: randomCategory.id,
      });
      labTestTypes = await models.LabTestType.findAll();
      for (let x = 0; x < repeatEntryCount; ++x) {
        for (let i = 0; i < labTestTypes.length; ++i) {
          const testType = labTestTypes[i];
          const encounter = await models.Encounter.create({
            ...(await createDummyEncounter(models)),
            patientId: labTestsPatient.id,
          });
          const publishedLabRequest = await models.LabRequest.create({
            ...(await randomLabRequest(models, {
              patientId: labTestsPatient.id,
              encounterId: encounter.id,
              status: LAB_REQUEST_STATUSES.PUBLISHED,
              labTestCategoryId: testType.labTestCategoryId,
              sampleTime: randomDate(),
            })),
          });
          const unpublishedLabRequest = await models.LabRequest.create({
            ...(await randomLabRequest(models, {
              patientId: labTestsPatient.id,
              encounterId: encounter.id,
              status: LAB_REQUEST_STATUSES.RECEPTION_PENDING,
              sampleTime: randomDate(),
            })),
          });
          const publishedLabTest = await models.LabTest.create({
            labRequestId: publishedLabRequest.id,
            labTestTypeId: testType.id,
          });
          publishedLabTests.push(publishedLabTest.id);
          const unpublishedLabTest = await models.LabTest.create({
            labRequestId: unpublishedLabRequest.id,
            labTestTypeId: testType.id,
          });
          unpublishedLabTests.push(unpublishedLabTest.id);
        }
      }
    });

    it('Defaults to only fetching published lab tests', async () => {
      const response = await app.get(`/api/patient/${labTestsPatient.id}/labTestResults`);
      expect(response).toHaveSucceeded();
      expect(response.body.count).toEqual(labTestTypes.length);
      response.body.data.forEach(testResults => {
        Object.values(testResults.results).flat().forEach(res =>
          expect(publishedLabTests).toContain(res.id),
        );
      });
    });

    it('Allows overriding the status filter', async () => {
      const response = await app.get(
        `/api/patient/${labTestsPatient.id}/labTestResults?status=${LAB_REQUEST_STATUSES.RECEPTION_PENDING}`,
      );
      expect(response).toHaveSucceeded();
      expect(response.body.count).toEqual(labTestTypes.length);
      response.body.data.forEach(testResults => {
        Object.values(testResults.results).flat().forEach(res =>
          expect(unpublishedLabTests).toContain(res.id),
        );
      });
    });

    it('Fetches lab tests across multiple categories', async () => {
      const response = await app.get(`/api/patient/${labTestsPatient.id}/labTestResults`);
      expect(response).toHaveSucceeded();
      expect(response.body.count).toEqual(labTestTypes.length);
      const uniqueCategories = [...new Set(response.body.data.map(x => x.testCategory))];
      expect(uniqueCategories.length).toBeGreaterThan(1);
    });

    it('Allows filtering lab tests by category', async () => {
      const response = await app.get(
        `/api/patient/${labTestsPatient.id}/labTestResults?categoryId=${randomCategory.id}`,
      );
      expect(response).toHaveSucceeded();
      response.body.data.forEach(labTest => {
        expect(labTest.testCategory).toEqual(randomCategory.name);
      });
    });

    it('excludes sensitive lab test results', async () => {
      const encounter = await models.Encounter.create({
        ...(await createDummyEncounter(models)),
        patientId: labTestsPatient.id,
      });
      const labRequestData = await randomSensitiveLabRequest(models, {
        patientId: labTestsPatient.id,
        encounterId: encounter.id,
        status: LAB_REQUEST_STATUSES.PUBLISHED,
        sampleTime: randomDate(),
      });
      await models.LabRequest.createWithTests(labRequestData);

      const response = await app.get(`/api/patient/${labTestsPatient.id}/labTestResults`);
      expect(response).toHaveSucceeded();
      expect(response.body.count).toEqual(10);
      expect(response.body.data.length).toEqual(10);
    });

    it('Allows filtering lab tests by individual test ids', async () => {
      const [testType] = labTestTypes;
      const response = await app
        .get(`/api/patient/${labTestsPatient.id}/labTestResults`)
        .query({ testIds: [testType.id] });
      expect(response).toHaveSucceeded();
      // Individual tests are not panels, so no panel groups are returned.
      expect(response.body.groups).toEqual([]);
      expect(response.body.data.map(result => result.testTypeId)).toEqual([testType.id]);
    });

    it('excludes sensitive lab test results when filtering by test id', async () => {
      const encounter = await models.Encounter.create({
        ...(await createDummyEncounter(models)),
        patientId: labTestsPatient.id,
      });
      const labRequestData = await randomSensitiveLabRequest(models, {
        patientId: labTestsPatient.id,
        encounterId: encounter.id,
        status: LAB_REQUEST_STATUSES.PUBLISHED,
        sampleTime: randomDate(),
      });
      await models.LabRequest.createWithTests(labRequestData);

      // The practitioner lacks the SensitiveLabRequest permission, so picking a sensitive test
      // explicitly must still return nothing.
      const response = await app
        .get(`/api/patient/${labTestsPatient.id}/labTestResults`)
        .query({ testIds: labRequestData.labTestTypeIds });
      expect(response).toHaveSucceeded();
      expect(response.body.count).toEqual(0);
      expect(response.body.data).toEqual([]);
    });

    it('Allows filtering lab tests by panel, grouping the panel members', async () => {
      const encounter = await models.Encounter.create({
        ...(await createDummyEncounter(models)),
        patientId: labTestsPatient.id,
      });
      const panelCategory = await randomReferenceData(models, 'labTestCategory');
      const panelTestTypes = await createLabTestTypes(models, panelCategory.id);
      const { id: panelId } = await models.LabTestPanel.create(fake(models.LabTestPanel));
      await Promise.all(
        panelTestTypes.map((testType, order) =>
          models.LabTestPanelLabTestTypes.create({
            labTestPanelId: panelId,
            labTestTypeId: testType.id,
            order,
          }),
        ),
      );
      await models.LabRequest.createWithTests(
        await randomLabRequest(models, {
          patientId: labTestsPatient.id,
          encounterId: encounter.id,
          categoryId: panelCategory.id,
          labTestPanelId: panelId,
          labTestTypeIds: panelTestTypes.map(testType => testType.id),
          status: LAB_REQUEST_STATUSES.PUBLISHED,
          sampleTime: randomDate(),
        }),
      );

      const response = await app
        .get(`/api/patient/${labTestsPatient.id}/labTestResults`)
        .query({ panelIds: [panelId] });
      expect(response).toHaveSucceeded();
      const expectedTypeIds = panelTestTypes.map(testType => testType.id).sort();
      // The panel is returned as a group with its member tests that have results.
      expect(response.body.groups).toHaveLength(1);
      expect(response.body.groups[0].id).toEqual(panelId);
      expect(response.body.groups[0].testTypeIds.slice().sort()).toEqual(expectedTypeIds);
      // The data holds exactly the panel's member tests.
      expect(response.body.data.map(result => result.testTypeId).sort()).toEqual(expectedTypeIds);
    });

    it("lists a category's tests alphabetically by name", async () => {
      const encounter = await models.Encounter.create({
        ...(await createDummyEncounter(models)),
        patientId: labTestsPatient.id,
      });
      const { id: categoryId } = await models.ReferenceData.create({
        ...fake(models.ReferenceData),
        type: 'labTestCategory',
      });
      // Distinct leading letters in a single case sort the same way under any database collation.
      const createType = name =>
        models.LabTestType.create({
          ...fake(models.LabTestType),
          name,
          code: name,
          labTestCategoryId: categoryId,
          isSensitive: false,
          availableFacilities: null,
        });
      const [zebra, apple, mango] = await Promise.all([
        createType('Zebratest'),
        createType('Appletest'),
        createType('Mangotest'),
      ]);
      await models.LabRequest.createWithTests(
        await randomLabRequest(models, {
          patientId: labTestsPatient.id,
          encounterId: encounter.id,
          categoryId,
          labTestCategoryId: categoryId,
          labTestTypeIds: [zebra.id, apple.id, mango.id],
          status: LAB_REQUEST_STATUSES.PUBLISHED,
          sampleTime: randomDate(),
        }),
      );

      const response = await app.get(
        `/api/patient/${labTestsPatient.id}/labTestResults?categoryId=${categoryId}`,
      );
      expect(response).toHaveSucceeded();
      expect(response.body.data.map(labTest => labTest.testType)).toEqual([
        'Appletest',
        'Mangotest',
        'Zebratest',
      ]);
    });

    it('groups a category view by its ordered panels, with the category\'s other tests as data', async () => {
      const encounter = await models.Encounter.create({
        ...(await createDummyEncounter(models)),
        patientId: labTestsPatient.id,
      });
      const category = await randomReferenceData(models, 'labTestCategory');
      const [panelType, looseType] = await createLabTestTypes(models, category.id);
      const panel = await models.LabTestPanel.create({
        ...fake(models.LabTestPanel),
        categoryId: category.id,
      });
      await models.LabTestPanelLabTestTypes.create({
        labTestPanelId: panel.id,
        labTestTypeId: panelType.id,
        order: 0,
      });
      // Order the panel (so it is "ordered under") and the loose test on their own — both published.
      await models.LabRequest.createWithTests(
        await randomLabRequest(models, {
          patientId: labTestsPatient.id,
          encounterId: encounter.id,
          categoryId: category.id,
          labTestPanelId: panel.id,
          labTestTypeIds: [panelType.id],
          status: LAB_REQUEST_STATUSES.PUBLISHED,
          sampleTime: randomDate(),
        }),
      );
      await models.LabRequest.createWithTests(
        await randomLabRequest(models, {
          patientId: labTestsPatient.id,
          encounterId: encounter.id,
          categoryId: category.id,
          labTestTypeIds: [looseType.id],
          status: LAB_REQUEST_STATUSES.PUBLISHED,
          sampleTime: randomDate(),
        }),
      );

      const response = await app.get(
        `/api/patient/${labTestsPatient.id}/labTestResults?categoryId=${category.id}`,
      );
      expect(response).toHaveSucceeded();
      // The ordered panel comes back as a group with its member; both tests are in the data so the
      // frontend shows the loose test under "Individual tests".
      const panelGroup = response.body.groups.find(group => group.id === panel.id);
      expect(panelGroup).toBeDefined();
      expect(panelGroup.testTypeIds).toContain(panelType.id);
      const dataIds = response.body.data.map(row => row.testTypeId);
      expect(dataIds).toContain(panelType.id);
      expect(dataIds).toContain(looseType.id);
    });

    it('shows only the picked tests when both a category and test ids are given', async () => {
      const encounter = await models.Encounter.create({
        ...(await createDummyEncounter(models)),
        patientId: labTestsPatient.id,
      });
      const category = await randomReferenceData(models, 'labTestCategory');
      const [pickedType, otherType] = await createLabTestTypes(models, category.id);
      await models.LabRequest.createWithTests(
        await randomLabRequest(models, {
          patientId: labTestsPatient.id,
          encounterId: encounter.id,
          categoryId: category.id,
          labTestTypeIds: [pickedType.id, otherType.id],
          status: LAB_REQUEST_STATUSES.PUBLISHED,
          sampleTime: randomDate(),
        }),
      );

      const response = await app
        .get(`/api/patient/${labTestsPatient.id}/labTestResults`)
        .query({ categoryId: category.id, testIds: [pickedType.id] });
      expect(response).toHaveSucceeded();
      // The category's other resulted test is not shown once a test is picked.
      expect(response.body.data.map(row => row.testTypeId)).toEqual([pickedType.id]);
    });

    it('scopes a picked panel to the picked category, leaving out its members in other categories', async () => {
      const encounter = await models.Encounter.create({
        ...(await createDummyEncounter(models)),
        patientId: labTestsPatient.id,
      });
      const panelCategory = await randomReferenceData(models, 'labTestCategory');
      const otherCategory = await models.ReferenceData.create({
        ...fake(models.ReferenceData),
        type: 'labTestCategory',
      });
      const [inCategoryType] = await createLabTestTypes(models, panelCategory.id);
      const [otherCategoryType] = await createLabTestTypes(models, otherCategory.id);
      const panel = await models.LabTestPanel.create({
        ...fake(models.LabTestPanel),
        categoryId: panelCategory.id,
      });
      await Promise.all(
        [inCategoryType, otherCategoryType].map((testType, order) =>
          models.LabTestPanelLabTestTypes.create({
            labTestPanelId: panel.id,
            labTestTypeId: testType.id,
            order,
          }),
        ),
      );
      await models.LabRequest.createWithTests(
        await randomLabRequest(models, {
          patientId: labTestsPatient.id,
          encounterId: encounter.id,
          categoryId: panelCategory.id,
          labTestPanelId: panel.id,
          labTestTypeIds: [inCategoryType.id, otherCategoryType.id],
          status: LAB_REQUEST_STATUSES.PUBLISHED,
          sampleTime: randomDate(),
        }),
      );

      const response = await app
        .get(`/api/patient/${labTestsPatient.id}/labTestResults`)
        .query({ categoryId: panelCategory.id, panelIds: [panel.id] });
      expect(response).toHaveSucceeded();
      expect(response.body.groups).toHaveLength(1);
      expect(response.body.groups[0].testTypeIds).toEqual([inCategoryType.id]);
      expect(response.body.data.map(row => row.testTypeId)).toEqual([inCategoryType.id]);
    });

    it('unions panel members and individual test ids, returning each distinct test once', async () => {
      const encounter = await models.Encounter.create({
        ...(await createDummyEncounter(models)),
        patientId: labTestsPatient.id,
      });
      const category = await randomReferenceData(models, 'labTestCategory');
      const [sharedType, panelOnlyType] = await createLabTestTypes(models, category.id);
      const { id: panelId } = await models.LabTestPanel.create(fake(models.LabTestPanel));
      await Promise.all(
        [sharedType, panelOnlyType].map((testType, order) =>
          models.LabTestPanelLabTestTypes.create({
            labTestPanelId: panelId,
            labTestTypeId: testType.id,
            order,
          }),
        ),
      );
      await models.LabRequest.createWithTests(
        await randomLabRequest(models, {
          patientId: labTestsPatient.id,
          encounterId: encounter.id,
          categoryId: category.id,
          labTestPanelId: panelId,
          labTestTypeIds: [sharedType.id, panelOnlyType.id],
          status: LAB_REQUEST_STATUSES.PUBLISHED,
          sampleTime: randomDate(),
        }),
      );

      // Pick the panel plus one of its members individually — the shared test is grouped under the
      // panel and the data set still holds it once.
      const response = await app
        .get(`/api/patient/${labTestsPatient.id}/labTestResults`)
        .query({ panelIds: [panelId], testIds: [sharedType.id] });
      expect(response).toHaveSucceeded();
      expect(response.body.groups).toHaveLength(1);
      expect(response.body.groups[0].testTypeIds.slice().sort()).toEqual(
        [sharedType.id, panelOnlyType.id].sort(),
      );
      expect(response.body.data.map(result => result.testTypeId).sort()).toEqual(
        [sharedType.id, panelOnlyType.id].sort(),
      );
    });

    describe('a test type shared by two panels on one request', () => {
      const createPanel = async (categoryId, testTypeIds) => {
        const panel = await models.LabTestPanel.create({ ...fake(models.LabTestPanel), categoryId });
        await Promise.all(
          testTypeIds.map((labTestTypeId, order) =>
            models.LabTestPanelLabTestTypes.create({
              labTestPanelId: panel.id,
              labTestTypeId,
              order,
            }),
          ),
        );
        return panel;
      };

      const setUp = async () => {
        const encounter = await models.Encounter.create({
          ...(await createDummyEncounter(models)),
          patientId: labTestsPatient.id,
        });
        const category = await randomReferenceData(models, 'labTestCategory');
        const [sharedType, otherType] = await createLabTestTypes(models, category.id);
        const firstPanel = await createPanel(category.id, [sharedType.id, otherType.id]);
        const secondPanel = await createPanel(category.id, [sharedType.id]);
        const labRequest = await models.LabRequest.createWithTests(
          await randomLabRequest(models, {
            patientId: labTestsPatient.id,
            encounterId: encounter.id,
            categoryId: category.id,
            labTestTypeIds: [],
            panels: [
              { labTestPanelId: firstPanel.id, labTestTypeIds: [sharedType.id, otherType.id] },
              { labTestPanelId: secondPanel.id, labTestTypeIds: [sharedType.id] },
            ],
            status: LAB_REQUEST_STATUSES.PUBLISHED,
            sampleTime: randomDate(),
          }),
        );
        const panelRequests = await models.LabTestPanelRequest.findAll({
          where: { labRequestId: labRequest.id },
        });
        const panelIdByPanelRequestId = new Map(
          panelRequests.map(panelRequest => [panelRequest.id, panelRequest.labTestPanelId]),
        );
        const sharedTests = await models.LabTest.findAll({
          where: { labRequestId: labRequest.id, labTestTypeId: sharedType.id },
        });
        const resultByPanelId = {};
        for (const [index, test] of sharedTests.entries()) {
          const result = `${(index + 1) * 11}`;
          await test.update({ result });
          resultByPanelId[panelIdByPanelRequestId.get(test.labTestPanelRequestId)] = result;
        }
        return { category, sharedType, firstPanel, secondPanel, resultByPanelId };
      };

      it('returns both results at the sample time, each tagged with its panel', async () => {
        const { sharedType, firstPanel, secondPanel, resultByPanelId } = await setUp();

        const response = await app
          .get(`/api/patient/${labTestsPatient.id}/labTestResults`)
          .query({ panelIds: [firstPanel.id, secondPanel.id] });
        expect(response).toHaveSucceeded();

        const sharedRow = response.body.data.find(row => row.testTypeId === sharedType.id);
        const resultsAtSampleTime = Object.values(sharedRow.results);
        expect(resultsAtSampleTime).toHaveLength(1);
        expect(
          Object.fromEntries(resultsAtSampleTime[0].map(result => [result.panelId, result.result])),
        ).toEqual(resultByPanelId);
        expect(resultByPanelId[firstPanel.id]).not.toEqual(resultByPanelId[secondPanel.id]);
      });

      it('lists the shared test under both panels', async () => {
        const { category, sharedType, firstPanel, secondPanel } = await setUp();

        const response = await app.get(
          `/api/patient/${labTestsPatient.id}/labTestResults?categoryId=${category.id}`,
        );
        expect(response).toHaveSucceeded();

        for (const panel of [firstPanel, secondPanel]) {
          const group = response.body.groups.find(({ id }) => id === panel.id);
          expect(group.testTypeIds).toContain(sharedType.id);
        }
      });

      it('leaves a panel out of the groups when its member has results only through another panel', async () => {
        const { sharedType, firstPanel } = await setUp();
        const unorderedPanel = await createPanel(sharedType.labTestCategoryId, [sharedType.id]);

        const response = await app
          .get(`/api/patient/${labTestsPatient.id}/labTestResults`)
          .query({ panelIds: [firstPanel.id, unorderedPanel.id] });
        expect(response).toHaveSucceeded();

        expect(response.body.groups.map(({ id }) => id)).toEqual([firstPanel.id]);
      });
    });

    it('attributes the tests of a historical single-panel request to that panel', async () => {
      const encounter = await models.Encounter.create({
        ...(await createDummyEncounter(models)),
        patientId: labTestsPatient.id,
      });
      const category = await randomReferenceData(models, 'labTestCategory');
      const [testType] = await createLabTestTypes(models, category.id);
      const panel = await models.LabTestPanel.create({
        ...fake(models.LabTestPanel),
        categoryId: category.id,
      });
      const labRequest = await models.LabRequest.create(
        await randomLabRequest(models, {
          patientId: labTestsPatient.id,
          encounterId: encounter.id,
          labTestCategoryId: category.id,
          status: LAB_REQUEST_STATUSES.PUBLISHED,
          sampleTime: randomDate(),
        }),
      );
      await models.LabTestPanelRequest.create({
        encounterId: encounter.id,
        labTestPanelId: panel.id,
        labRequestId: labRequest.id,
      });
      await models.LabTest.create({ labRequestId: labRequest.id, labTestTypeId: testType.id });

      const response = await app
        .get(`/api/patient/${labTestsPatient.id}/labTestResults`)
        .query({ testIds: [testType.id] });
      expect(response).toHaveSucceeded();

      const [row] = response.body.data;
      expect(Object.values(row.results).flat()).toEqual([
        expect.objectContaining({ panelId: panel.id }),
      ]);
    });

    it('excludes results from a soft-deleted encounter', async () => {
      const encounter = await models.Encounter.create({
        ...(await createDummyEncounter(models)),
        patientId: labTestsPatient.id,
      });
      const category = await randomReferenceData(models, 'labTestCategory');
      const [testType] = await createLabTestTypes(models, category.id);
      await models.LabRequest.createWithTests(
        await randomLabRequest(models, {
          patientId: labTestsPatient.id,
          encounterId: encounter.id,
          categoryId: category.id,
          labTestTypeIds: [testType.id],
          status: LAB_REQUEST_STATUSES.PUBLISHED,
          sampleTime: randomDate(),
        }),
      );
      await encounter.destroy();

      const response = await app
        .get(`/api/patient/${labTestsPatient.id}/labTestResults`)
        .query({ testIds: [testType.id] });
      expect(response).toHaveSucceeded();
      expect(response.body.count).toEqual(0);
      expect(response.body.data).toEqual([]);
    });

    it('marks a result as edited when only its secondary result changed', async () => {
      const encounter = await models.Encounter.create({
        ...(await createDummyEncounter(models)),
        patientId: labTestsPatient.id,
      });
      const category = await randomReferenceData(models, 'labTestCategory');
      const [testType] = await createLabTestTypes(models, category.id);
      const labRequest = await models.LabRequest.createWithTests(
        await randomLabRequest(models, {
          patientId: labTestsPatient.id,
          encounterId: encounter.id,
          categoryId: category.id,
          labTestTypeIds: [testType.id],
          status: LAB_REQUEST_STATUSES.PUBLISHED,
          sampleTime: randomDate(),
        }),
      );
      const [labTest] = await labRequest.getTests();
      // Fill the result once (not an edit), then edit only the secondary result.
      await labTest.update({ result: 'Positive', secondaryResult: 'A' });
      await labTest.update({ secondaryResult: 'B' });

      const response = await app
        .get(`/api/patient/${labTestsPatient.id}/labTestResults`)
        .query({ testIds: [testType.id] });
      expect(response).toHaveSucceeded();
      const test = response.body.data.find(row => row.testTypeId === testType.id);
      expect(test).toBeDefined();
      expect(Object.values(test.results).flat().some(cell => cell.isEdited === true)).toBe(true);
    });

    it('does not mark a result as edited when its result and secondary result were each filled once', async () => {
      const encounter = await models.Encounter.create({
        ...(await createDummyEncounter(models)),
        patientId: labTestsPatient.id,
      });
      const category = await randomReferenceData(models, 'labTestCategory');
      const [testType] = await createLabTestTypes(models, category.id);
      const labRequest = await models.LabRequest.createWithTests(
        await randomLabRequest(models, {
          patientId: labTestsPatient.id,
          encounterId: encounter.id,
          categoryId: category.id,
          labTestTypeIds: [testType.id],
          status: LAB_REQUEST_STATUSES.PUBLISHED,
          sampleTime: randomDate(),
        }),
      );
      const [labTest] = await labRequest.getTests();
      // A single fill of each field is not an edit (the TAM-3101 regression).
      await labTest.update({ result: 'Positive', secondaryResult: 'A' });

      const response = await app
        .get(`/api/patient/${labTestsPatient.id}/labTestResults`)
        .query({ testIds: [testType.id] });
      expect(response).toHaveSucceeded();
      const test = response.body.data.find(row => row.testTypeId === testType.id);
      expect(test).toBeDefined();
      expect(Object.values(test.results).flat().every(cell => cell.isEdited === false)).toBe(true);
    });

    it('returns results for a large selection of test ids, past the qs array limit', async () => {
      const encounter = await models.Encounter.create({
        ...(await createDummyEncounter(models)),
        patientId: labTestsPatient.id,
      });
      const category = await randomReferenceData(models, 'labTestCategory');
      // More than qs's default arrayLimit (20), so the query string degrades to an index-keyed
      // object that toArrayParam must normalise back to a list — the spec allows unlimited picks.
      const manyTypes = await Promise.all(
        Array.from({ length: 25 }, () =>
          models.LabTestType.create({
            ...fake(models.LabTestType),
            labTestCategoryId: category.id,
          }),
        ),
      );
      const typeIds = manyTypes.map(type => type.id);
      await models.LabRequest.createWithTests(
        await randomLabRequest(models, {
          patientId: labTestsPatient.id,
          encounterId: encounter.id,
          categoryId: category.id,
          labTestTypeIds: typeIds,
          status: LAB_REQUEST_STATUSES.PUBLISHED,
          sampleTime: randomDate(),
        }),
      );

      const response = await app
        .get(`/api/patient/${labTestsPatient.id}/labTestResults`)
        .query({ testIds: typeIds });
      expect(response).toHaveSucceeded();
      const returnedIds = response.body.data.map(row => row.testTypeId);
      typeIds.forEach(id => expect(returnedIds).toContain(id));
    });

    describe('with the SensitiveLabRequest permission', () => {
      disableHardcodedPermissionsForSuite();

      it('returns sensitive lab test results when filtering by test id', async () => {
        const encounter = await models.Encounter.create({
          ...(await createDummyEncounter(models)),
          patientId: labTestsPatient.id,
        });
        const labRequestData = await randomSensitiveLabRequest(models, {
          patientId: labTestsPatient.id,
          encounterId: encounter.id,
          status: LAB_REQUEST_STATUSES.PUBLISHED,
          sampleTime: randomDate(),
        });
        await models.LabRequest.createWithTests(labRequestData);

        const permittedApp = await baseApp.asNewRole([
          ['read', 'Patient'],
          ['list', 'LabTest'],
          ['list', 'SensitiveLabRequest'],
        ]);
        const response = await permittedApp
          .get(`/api/patient/${labTestsPatient.id}/labTestResults`)
          .query({ testIds: labRequestData.labTestTypeIds });
        expect(response).toHaveSucceeded();
        expect(response.body.data.map(result => result.testTypeId).sort()).toEqual(
          labRequestData.labTestTypeIds.slice().sort(),
        );
      });
    });
  });
});
