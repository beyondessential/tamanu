import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestContext } from '../utilities';
import { testReportPermissions } from './reportsApiCommon';
import { GENERIC_SURVEY_EXPORT_REPORT_ID } from '@tamanu/constants';

describe('ReportRequest', () => {
  let baseApp = null;
  let ctx;
  let reportVersionId;

  beforeAll(async () => {
    ctx = await createTestContext();
    baseApp = ctx.baseApp;
    const { ReportDefinitionVersion } = ctx.store.models;
    const version = await ReportDefinitionVersion.findOne({
      where: { reportDefinitionId: GENERIC_SURVEY_EXPORT_REPORT_ID },
    });
    reportVersionId = version.id;
  });
  afterAll(() => ctx.close());

  it('should reject reading a patient with insufficient permissions', async () => {
    const noPermsApp = await baseApp.asRole('base');
    const result = await noPermsApp.post('/api/reportRequest/').send({
      reportId: reportVersionId,
    });
    expect(result).toBeForbidden();
  });

  describe('permissions', () => {
    testReportPermissions(
      () => ctx,
      (reportApp, reportId, data = {}) =>
        reportApp
          .post('/api/reportRequest')
          .send({ reportId, emailList: ['example@gmail.com'], ...data }),
    );
  });

  describe('write', () => {
    let app = null;
    beforeAll(async () => {
      app = await baseApp.asRole('practitioner');
    });

    it('should fail with 404 and message if report module is not found', async () => {
      const res = await app.post('/api/reportRequest').send({
        reportId: 'invalid-report',
        emailList: [],
      });
      expect(res).toHaveStatus(404);
      expect(res.body).toMatchObject({ error: { message: 'Report module not found' } });
    });

    it('should create a new report request', async () => {
      const result = await app.post('/api/reportRequest').send({
        reportId: reportVersionId,
        emailList: ['example@gmail.com', 'other@gmail.com'],
      });
      expect(result).toHaveSucceeded();
      expect(result.body).toHaveProperty('id');

      expect(result.body).toHaveProperty('reportDefinitionVersionId', reportVersionId);
      expect(result.body).toHaveProperty(
        'recipients',
        JSON.stringify({ email: ['example@gmail.com', 'other@gmail.com'] }),
      );
      expect(result.body).toHaveProperty('requestedByUserId', app.user.dataValues.id);
    });

    it.each(['a@x.c', 'a@localhost', 'Example <example@gmail.com>'])(
      'should reject the recipient %s and create no request',
      async invalidEmail => {
        const { ReportRequest } = ctx.store.models;
        const requestCountBefore = await ReportRequest.count();

        const result = await app.post('/api/reportRequest').send({
          reportId: reportVersionId,
          emailList: ['example@gmail.com', invalidEmail],
        });

        expect(result).toHaveStatus(422);
        expect(await ReportRequest.count()).toBe(requestCountBefore);
      },
    );

    it.each([
      { description: 'missing', emailList: undefined },
      { description: 'empty', emailList: [] },
      { description: 'not a list', emailList: 'example@gmail.com' },
    ])('should reject recipients that are $description and create no request', async ({ emailList }) => {
      const { ReportRequest } = ctx.store.models;
      const requestCountBefore = await ReportRequest.count();

      const result = await app.post('/api/reportRequest').send({
        reportId: reportVersionId,
        emailList,
      });

      expect(result).toHaveStatus(422);
      expect(await ReportRequest.count()).toBe(requestCountBefore);
    });

    // This context has no reporting connections, which is what a server whose reporting roles
    // failed to initialise looks like. A report is not run on the application's own connection.
    it('should fail with 400 when the reporting connections are unavailable', async () => {
      const adminApp = await baseApp.asRole('admin');
      const { ReportDefinition, ReportDefinitionVersion } = ctx.store.models;
      const definition = await ReportDefinition.create({
        name: 'Report run without reporting connections',
      });
      const version = await ReportDefinitionVersion.create({
        versionNumber: 1,
        status: 'published',
        userId: adminApp.user.dataValues.id,
        queryOptions: JSON.stringify({ defaultDateRange: 'allTime', parameters: [] }),
        query: 'select 1',
        reportDefinitionId: definition.id,
      });
      const res = await adminApp.post(`/api/reports/${version.id}`).send({});
      expect(res).toHaveStatus(400);
      expect(res.body).toMatchObject({
        error: { message: expect.stringContaining('No reporting instance found') },
      });
    });
  });
});
