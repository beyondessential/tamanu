import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { DEVICE_SCOPES, SERVER_TYPES } from '@tamanu/constants';
import { fake } from '@tamanu/fake-data/fake';
import { CentralSyncManager } from '../../app/sync/CentralSyncManager';
import { createTestContext } from '../utilities';

describe('sync session storage encryption', () => {
  let ctx;
  let models;
  let baseApp;
  let token;

  const deviceId = 'storage-encryption-device';
  const facilityId = 'storage-encryption-facility';

  const startSession = async body => {
    const response = await baseApp
      .post('/api/sync')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Tamanu-Client', SERVER_TYPES.MOBILE)
      .send({ facilityIds: [facilityId], lastSyncedTick: 0, isMobile: true, ...body });
    expect(response).toHaveSucceeded();
    expect(response.body.status).toBe('goodToGo');
    return models.SyncSession.findByPk(response.body.sessionId);
  };

  beforeAll(async () => {
    ctx = await createTestContext();
    baseApp = ctx.baseApp;
    models = ctx.store.models;

    const role = await models.Role.create(fake(models.Role));
    const user = await models.User.create(
      fake(models.User, { password: 'password', role: role.id }),
    );
    await models.Facility.create(fake(models.Facility, { id: facilityId }));
    await models.Device.create(
      fake(models.Device, {
        id: deviceId,
        registeredById: user.id,
        scopes: [DEVICE_SCOPES.SYNC_CLIENT],
      }),
    );

    CentralSyncManager.overrideConfig({
      sync: {
        awaitPreparation: true,
        maxConcurrentSessions: 10,
        maxRecordsPerSnapshotChunk: 1000000000,
        lookupTable: { enabled: false },
      },
    });

    const loginResponse = await baseApp
      .post('/api/login')
      .set('X-Tamanu-Client', SERVER_TYPES.MOBILE)
      .send({
        email: user.email,
        password: 'password',
        deviceId,
        scopes: [DEVICE_SCOPES.SYNC_CLIENT],
      });
    expect(loginResponse).toHaveSucceeded();
    token = loginResponse.body.token;
  });

  afterAll(async () => {
    CentralSyncManager.restoreConfig();
    await ctx.close();
  });

  it("records the tablet's storage encryption status in the session's debug info", async () => {
    const session = await startSession({ storageEncryption: 'INACTIVE' });
    expect(session.debugInfo.storageEncryption).toBe('INACTIVE');
  });

  it.each([
    ['an unknown status', 'NOT_A_STATUS'],
    ['a non-string', { status: 'ACTIVE' }],
    ['an object String() cannot convert', { toString: 'x' }],
  ])('records nothing for %s', async (_, storageEncryption) => {
    const session = await startSession({ storageEncryption });
    expect(session.debugInfo).not.toHaveProperty('storageEncryption');
  });

  it('records nothing for a client that does not report it', async () => {
    const session = await startSession({});
    expect(session.debugInfo).not.toHaveProperty('storageEncryption');
  });
});
