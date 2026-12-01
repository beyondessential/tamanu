import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import config from 'config';
import { randomUUID } from 'node:crypto';

import {
  VISIBILITY_STATUSES,
  getPreAdmissionLocationCode,
  getPreAdmissionLocationId,
  PRE_ADMISSION_LOCATION_NAME,
} from '@tamanu/constants';
import { fake } from '@tamanu/fake-data/fake';
import { selectFacilityIds } from '@tamanu/utils/selectFacilityIds';

import { createTestContext } from '../utilities';

describe('Location routes', () => {
  const [facilityId] = selectFacilityIds(config);
  const placeholderLocationId = getPreAdmissionLocationId(facilityId);

  let ctx;
  let models;
  let app;
  let locationGroup;

  beforeAll(async () => {
    ctx = await createTestContext();
    models = ctx.models;
    app = await ctx.baseApp.asRole('admin');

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
    locationGroup = await models.LocationGroup.create(fake(models.LocationGroup, { facilityId }));
  });

  afterAll(() => ctx.close());

  describe('PUT /location/:id', () => {
    it('refuses editing the pre-admission placeholder', async () => {
      const result = await app.put(`/api/location/${placeholderLocationId}`).send({
        name: 'Bed 9',
        visibilityStatus: VISIBILITY_STATUSES.CURRENT,
        locationGroupId: locationGroup.id,
      });
      expect(result).toHaveRequestError();
      const placeholder = await models.Location.findByPk(placeholderLocationId);
      expect(placeholder.name).toBe(PRE_ADMISSION_LOCATION_NAME);
      expect(placeholder.visibilityStatus).toBe(VISIBILITY_STATUSES.SYSTEM);
    });

    it('refuses editing any location with the system status', async () => {
      const systemLocation = await models.Location.create(
        fake(models.Location, { facilityId, visibilityStatus: VISIBILITY_STATUSES.SYSTEM }),
      );
      const result = await app
        .put(`/api/location/${systemLocation.id}`)
        .send({ visibilityStatus: VISIBILITY_STATUSES.CURRENT });
      expect(result).toHaveRequestError();
      const reloaded = await models.Location.findByPk(systemLocation.id);
      expect(reloaded.visibilityStatus).toBe(VISIBILITY_STATUSES.SYSTEM);
    });

    it('refuses giving an ordinary location the system status', async () => {
      const ordinary = await models.Location.create(
        fake(models.Location, {
          facilityId,
          locationGroupId: locationGroup.id,
          visibilityStatus: VISIBILITY_STATUSES.CURRENT,
        }),
      );
      const result = await app
        .put(`/api/location/${ordinary.id}`)
        .send({ visibilityStatus: VISIBILITY_STATUSES.SYSTEM });
      expect(result).toHaveRequestError();
      expect((await models.Location.findByPk(ordinary.id)).visibilityStatus).toBe(
        VISIBILITY_STATUSES.CURRENT,
      );
    });

    it('refuses giving an ordinary location a placeholder code', async () => {
      const ordinary = await models.Location.create(
        fake(models.Location, { facilityId, locationGroupId: locationGroup.id }),
      );
      const result = await app
        .put(`/api/location/${ordinary.id}`)
        .send({ code: getPreAdmissionLocationCode('some-other-facility') });
      expect(result).toHaveRequestError();
      expect((await models.Location.findByPk(ordinary.id)).code).toBe(ordinary.code);
    });

    it('still edits an existing ordinary location whose code starts with the placeholder prefix', async () => {
      const ordinary = await models.Location.create(
        fake(models.Location, {
          facilityId,
          locationGroupId: locationGroup.id,
          code: `preadmission-clinic-${randomUUID()}`,
        }),
      );
      const result = await app
        .put(`/api/location/${ordinary.id}`)
        .send({ code: ordinary.code, name: 'Renamed, same code' });
      expect(result).toHaveSucceeded();
      expect((await models.Location.findByPk(ordinary.id)).name).toBe('Renamed, same code');
    });

    it('is forbidden, not refused, for a user without location permissions', async () => {
      const baseRoleApp = await ctx.baseApp.asRole('base');
      const result = await baseRoleApp
        .put(`/api/location/${placeholderLocationId}`)
        .send({ name: 'Bed 9' });
      expect(result).toBeForbidden();
    });

    it('still edits an ordinary location', async () => {
      const ordinary = await models.Location.create(
        fake(models.Location, { facilityId, locationGroupId: locationGroup.id }),
      );
      const result = await app.put(`/api/location/${ordinary.id}`).send({ name: 'Renamed' });
      expect(result).toHaveSucceeded();
      expect((await models.Location.findByPk(ordinary.id)).name).toBe('Renamed');
    });
  });

  describe('POST /location', () => {
    const locationBody = overrides => ({
      code: `route-test-${randomUUID()}`,
      name: 'Route test',
      facilityId,
      locationGroupId: locationGroup.id,
      ...overrides,
    });

    it('refuses creating a placeholder id', async () => {
      const id = getPreAdmissionLocationId('some-other-facility');
      const result = await app.post('/api/location').send(locationBody({ id }));
      expect(result).toHaveRequestError();
      expect(await models.Location.findByPk(id)).toBeNull();
    });

    it('refuses creating a location with the system status', async () => {
      const result = await app
        .post('/api/location')
        .send(locationBody({ visibilityStatus: VISIBILITY_STATUSES.SYSTEM }));
      expect(result).toHaveRequestError();
    });

    it('refuses creating a location with a placeholder code', async () => {
      const code = getPreAdmissionLocationCode('some-other-facility');
      const result = await app.post('/api/location').send(locationBody({ code }));
      expect(result).toHaveRequestError();
      expect(await models.Location.findOne({ where: { code } })).toBeNull();
    });

    it('is forbidden, not refused, for a user without location permissions', async () => {
      const baseRoleApp = await ctx.baseApp.asRole('base');
      const result = await baseRoleApp
        .post('/api/location')
        .send(locationBody({ visibilityStatus: VISIBILITY_STATUSES.SYSTEM }));
      expect(result).toBeForbidden();
    });

    it('still creates an ordinary location', async () => {
      const result = await app.post('/api/location').send(locationBody({}));
      expect(result).toHaveSucceeded();
    });
  });
});
