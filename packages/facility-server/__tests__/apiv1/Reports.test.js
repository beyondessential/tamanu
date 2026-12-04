import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { disableHardcodedPermissionsForSuite } from '@tamanu/shared/test-helpers';
import { fake } from '@tamanu/fake-data/fake';
import { SYNC_TICK_FLAGS } from '@tamanu/database/sync';

import config from 'config';
import { GENERIC_SURVEY_EXPORT_REPORT_ID, REPORT_DB_CONNECTIONS } from '@tamanu/constants';
import { createTestContext } from '../utilities';
import { setupReportPermissionsTest, testReportPermissions } from './reportsApiCommon';
import { selectFacilityIds } from '@tamanu/utils/selectFacilityIds';

const reportsUtils = {
  ...(await vi.importActual('@tamanu/shared/reports')),
};

describe('Reports', () => {
  let baseApp = null;
  let ctx;

  beforeAll(async () => {
    // Reports only run on the reporting roles' connections, never the app's own.
    ctx = await createTestContext({ enableReportInstances: true });
    baseApp = ctx.baseApp;
  });
  afterAll(() => ctx.close());
  disableHardcodedPermissionsForSuite();

  describe('database defined reports', () => {
    let adminApp = null;
    let reportDefinitionVersion = null;
    let user = null;

    beforeAll(async () => {
      adminApp = await baseApp.asRole('admin');
      const { models } = ctx;
      user = await models.User.create({
        ...fake(models.User),
        email: 'test@tamanu.io',
      });
      const definition = await models.ReportDefinition.create({
        ...fake(models.ReportDefinition),
        name: 'test-report',
        dbSchema: REPORT_DB_CONNECTIONS.RAW,
      });
      reportDefinitionVersion = await models.ReportDefinitionVersion.create({
        versionNumber: 1,
        reportDefinitionId: definition.id,
        status: 'published',
        userId: user.id,
        queryOptions: JSON.stringify({
          parameters: [{ parameterField: 'EmailField', name: 'email' }],
          defaultDateRange: 'allTime',
        }),
        query:
          'SELECT id, email from users WHERE CASE WHEN :email IS NOT NULL THEN email = :email ELSE TRUE END;',
      });
    });

    it('should run a simple database defined report', async () => {
      const response = await adminApp.post(`/api/reports/${reportDefinitionVersion.id}`);
      expect(response).toHaveSucceeded();
      // There will be more than one user because of the app context
      expect(response.body.length).toBeGreaterThan(1);
    });

    it('should apply filters on a database defined report', async () => {
      const response = await adminApp.post(`/api/reports/${reportDefinitionVersion.id}`).send({
        parameters: {
          email: user.email,
        },
      });
      expect(response).toHaveSucceeded();
      expect(response.body.length).toEqual(2);
      const headerRow = response.body[0];
      const firstRow = response.body[1];
      expect(headerRow[0]).toEqual('id');
      expect(headerRow[1]).toEqual('email');
      expect(firstRow[1]).toEqual(user.email);
    });

    it('should include the currentFacilityId parameter', async () => {
      const [facilityId] = selectFacilityIds(config);
      const definition = await ctx.models.ReportDefinition.create({
        ...fake(ctx.models.ReportDefinition),
        dbSchema: REPORT_DB_CONNECTIONS.RAW,
      });
      const def = await ctx.models.ReportDefinitionVersion.create({
        reportDefinitionId: definition.id,
        versionNumber: 1,
        status: 'published',
        userId: user.id,
        queryOptions: JSON.stringify({
          defaultDateRange: 'allTime',
          parameters: [{ parameterField: 'DummyField', name: 'dummy' }],
        }),
        query: 'SELECT id FROM facilities WHERE id = :currentFacilityId',
      });
      const report = await def.dataGenerator({ ...ctx, facilityId }, {});
      expect(report).toEqual([['id'], [facilityId]]);
    });

    it('should run a report pulled from central', async () => {
      const { models } = ctx;
      const pulled = { updatedAtSyncTick: SYNC_TICK_FLAGS.INCOMING_FROM_CENTRAL_SERVER };
      const definition = await models.ReportDefinition.create({
        ...fake(models.ReportDefinition),
        dbSchema: REPORT_DB_CONNECTIONS.RAW,
        ...pulled,
      });
      const pulledVersion = await models.ReportDefinitionVersion.create({
        reportDefinitionId: definition.id,
        versionNumber: 1,
        status: 'published',
        userId: user.id,
        queryOptions: JSON.stringify({
          parameters: [{ parameterField: 'DummyField', name: 'userId' }],
          defaultDateRange: 'allTime',
        }),
        query: 'SELECT id FROM users WHERE id = :userId',
        ...pulled,
      });
      await pulledVersion.reload();
      expect(Number(pulledVersion.updatedAtSyncTick)).toBe(SYNC_TICK_FLAGS.LAST_UPDATED_ELSEWHERE);

      const response = await adminApp
        .post(`/api/reports/${pulledVersion.id}`)
        .send({ parameters: { userId: user.id } });
      expect(response).toHaveSucceeded();
      expect(response.body).toEqual([['id'], [user.id]]);
    });

    it('should refuse to run a report when the reporting connections are unavailable', async () => {
      await expect(
        reportDefinitionVersion.dataGenerator({ ...ctx, reportSchemaStores: null }, {}),
      ).rejects.toThrow(/No reporting instance found/);
    });
  });

  describe('list', () => {
    disableHardcodedPermissionsForSuite();
    it('should get permitted db and builtin reports', async () => {
      // Arrange
      const { app, permittedReports } = await setupReportPermissionsTest(baseApp, ctx.models);

      // Act
      const res = await app.get('/api/reports');

      // Assert
      expect(res).toHaveSucceeded();
      expect(res.body).toHaveLength(permittedReports.length);
      expect(res.body.map(r => r.id).sort()).toEqual(
        permittedReports.map(r => `${r.id}_version-1`).sort(),
      );
    });
  });

  describe('post permissions', () => {
    testReportPermissions(
      () => ctx,
      (reportApp, reportId, data = {}) => reportApp.post(`/api/reports/${reportId}`).send(data),
    );
  });

  describe('post', () => {
    let surveyReportVersionId;

    disableHardcodedPermissionsForSuite();

    beforeAll(async () => {
      const { models } = ctx;
      const version = await models.ReportDefinitionVersion.findOne({
        where: { reportDefinitionId: GENERIC_SURVEY_EXPORT_REPORT_ID },
      });
      surveyReportVersionId = version.id;
    });

    it('should reject reading a report with insufficient permissions', async () => {
      const app = await baseApp.asRole('base');
      const result = await app.post(`/api/reports/${surveyReportVersionId}`, {});
      expect(result).toBeForbidden();
    });

    it('should fail with 404 and message if report module is not found', async () => {
      vi.spyOn(reportsUtils, 'getReportModule').mockResolvedValue(null);
      const app = await baseApp.asRole('practitioner');
      const res = await app.post('/api/reports/invalid-report', {});
      expect(res).toHaveStatus(404);
      expect(res.body).toMatchObject({ error: { message: 'Report module not found' } });
    });

    it('should fail with 400 and error message if dataGenerator encounters error', async () => {
      const { models } = ctx;
      // Create a survey for the test
      const program = await models.Program.create(fake(models.Program));
      const survey = await models.Survey.create({
        ...fake(models.Survey),
        programId: program.id,
      });

      const app = await baseApp.asNewRole([
        ['run', 'ReportDefinition', GENERIC_SURVEY_EXPORT_REPORT_ID],
        ['read', 'Survey', survey.id],
      ]);
      const res = await app.post(`/api/reports/${surveyReportVersionId}`).send({
        parameters: {
          surveyId: survey.id,
          fromDate: '2020-01-01',
          toDate: 'invalid-date',
        },
      });
      expect(res).toHaveStatus(400);
      expect(res.body).toMatchObject({
        error: { message: '“invalid-date” (string) can’t be parsed into a Date' },
      });
    });
  });
});
