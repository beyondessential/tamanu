import express from 'express';
import asyncHandler from 'express-async-handler';
import { Op } from 'sequelize';
import * as z from 'zod';

import { DEVICE_SCOPES, STORAGE_ENCRYPTION_STATUSES } from '@tamanu/constants';
import { completeSyncSession } from '@tamanu/database/sync';
import { ForbiddenError, InvalidParameterError, NotFoundError } from '@tamanu/errors';
import { log } from '@tamanu/shared/services/logging';

import { CentralSyncManager } from './CentralSyncManager';

// spec: SYNC#session-ownership
// A session is served only to the user and device that started it: knowing its id is not enough.
// An unknown session is left to the handler, which reports it as it would anyway.
const loadOwnSyncSession = async (req, sessionId) => {
  const session = await req.models.SyncSession.findByPk(sessionId);
  if (!session) {
    return;
  }

  const { userId, deviceId } = session.parameters;
  if (userId !== req.user.id || deviceId !== req.device.id) {
    throw new ForbiddenError('Sync session was started by another user or device');
  }
  req.syncSession = session;
};

/**
 * @typedef {import('../ApplicationContext').ApplicationContext} ApplicationContext
 */

/** @param ctx {ApplicationContext} */
export const buildSyncRoutes = ctx => {
  const syncManager = new CentralSyncManager(ctx);
  const syncRoutes = express.Router();
  syncRoutes.use(({ device, body: { deviceId } }, _res, next) => {
    if (!device) {
      throw new ForbiddenError('Sync requires an authenticated device ID (ie provided at login)');
    }
    device.ensureHasScope(DEVICE_SCOPES.SYNC_CLIENT);

    if (deviceId) {
      log.warn('Providing deviceId in the request body is deprecated');
      if (device.id !== deviceId) {
        throw new ForbiddenError('Device ID mismatch');
      }
    }

    next();
  });

  syncRoutes.param('sessionId', (req, _res, next, sessionId) => {
    loadOwnSyncSession(req, sessionId).then(() => next(), next);
  });

  // An unrecognised status is dropped rather than refused, so it never stops a device syncing.
  const storageEncryptionSchema = z.enum(STORAGE_ENCRYPTION_STATUSES).optional().catch(undefined);

  // spec: SYNC#starting-a-session
  // create new sync session or join/update the queue for one
  syncRoutes.post(
    '/',
    asyncHandler(async (req, res) => {
      const {
        store,
        user,
        device,
        body: { lastSyncedTick = 0, urgent = false, facilityIds, isMobile, storageEncryption },
        models: { SyncQueuedDevice, SyncSession },
      } = req;

      if (!facilityIds || facilityIds.length === 0) {
        throw new InvalidParameterError('No facilities provided');
      }

      const userInstance = await store.models.User.findByPk(user.id);
      if (!(await userInstance.canSync(facilityIds, req))) {
        throw new ForbiddenError('User cannot sync');
      }
      for (const facilityId of facilityIds) {
        if (!(await userInstance.canAccessFacility(facilityId))) {
          throw new ForbiddenError('User does not have access to facility');
        }
      }

      // first check if our device has any stale sessions...
      const staleSessions = await SyncSession.findAll({
        where: {
          completedAt: { [Op.is]: null },
          parameters: {
            deviceId: device.id,
          },
        },
      });

      // ... and close them out if so
      // (highly likely 0 or 1, but still loop as multiples are still theoretically possible)
      for (const session of staleSessions) {
        await completeSyncSession(
          store,
          session.id,
          'Session marked as completed due to its device reconnecting',
        );
        const durationMs = Date.now() - session.startTime;
        log.info('StaleSyncSessionCleaner.closedReconnectedSession', {
          sessionId: session.id,
          durationMs,
          facilityIds,
          deviceId: device.id,
        });
      }

      // now update our position in the queue and check if we're at the front of it
      const queueRecord = await SyncQueuedDevice.checkSyncRequest(device.id, {
        lastSyncedTick,
        urgent,
        facilityIds,
      });
      log.info('Queue position', queueRecord.get({ plain: true }));

      // if we're not at the front of the queue, we're waiting
      if (queueRecord.id !== device.id) {
        res.send({
          status: 'waitingInQueue',
          behind: queueRecord,
        });
        return;
      }

      // we're at the front of the queue; run capacity check
      const isSyncCapacityFull = await syncManager.getIsSyncCapacityFull();
      if (isSyncCapacityFull) {
        res.send({ status: 'activeSync' });
        return;
      }

      const releaseCreateSessionLock = await syncManager.takeCreateSessionLock();
      if (!releaseCreateSessionLock) {
        // Couldn't acquire lock, another session is being created
        res.send({ status: 'activeSync' });
        return;
      }

      try {
        // remove our place in the queue before starting sync
        // (if the resulting sync has an error, we'll be knocked to the back of the queue
        // but that's fine. It will leave some room for non-errored devices to sync, and
        // our requests will get priority once our error resolves as we'll have an older
        // lastSyncedTick)
        await queueRecord.destroy();

        const recognisedStorageEncryption = storageEncryptionSchema.parse(storageEncryption);
        if (storageEncryption !== undefined && recognisedStorageEncryption === undefined) {
          log.warn('Sync start: unrecognised storage encryption status dropped', {
            deviceId: device.id,
            storageEncryption: JSON.stringify(storageEncryption).slice(0, 64),
          });
        }

        const { sessionId, tick } = await syncManager.startSession({
          userId: user.id,
          deviceId: device.id,
          facilityIds,
          isMobile,
          storageEncryption: recognisedStorageEncryption,
        });

        res.json({ status: 'goodToGo', sessionId, tick });
      } finally {
        await releaseCreateSessionLock();
      }
    }),
  );

  // fetch if the session is ready to start syncing
  syncRoutes.get(
    '/:sessionId/ready',
    asyncHandler(async (req, res) => {
      const { params } = req;
      const { sessionId } = params;
      const ready = await syncManager.checkSessionReady(sessionId);
      res.json(ready);
    }),
  );

  // fetch sync metadata
  syncRoutes.get(
    '/:sessionId/metadata',
    asyncHandler(async (req, res) => {
      const { params } = req;
      const { startedAtTick } = await syncManager.fetchSyncMetadata(params.sessionId);
      res.json({ startedAtTick });
    }),
  );

  // set the since and facilityId for a pull session
  syncRoutes.post(
    '/:sessionId/pull/initiate',
    asyncHandler(async (req, res) => {
      const { params, body, device, syncSession } = req;
      const {
        since: sinceString,
        facilityIds: requestedFacilityIds,
        tablesToInclude,
        tablesForFullResync,
      } = body;
      const since = parseInt(sinceString, 10);
      if (isNaN(since)) {
        throw new Error('Must provide "since" when creating a pull filter, even if it is 0');
      }
      if (!syncSession) {
        throw new NotFoundError(`Sync session '${params.sessionId}' not found`);
      }

      // spec: SYNC#pulling
      // the pull covers only facilities the session was authorised for when it started. A pull
      // naming none of them, by omitting the field or sending an empty list, covers them all
      const sessionFacilityIds = syncSession.parameters.facilityIds ?? [];
      const facilityIds = requestedFacilityIds?.length ? requestedFacilityIds : sessionFacilityIds;
      if (!Array.isArray(facilityIds) || facilityIds.length === 0) {
        throw new InvalidParameterError('Pull must name at least one facility');
      }
      if (facilityIds.some(facilityId => !sessionFacilityIds.includes(facilityId))) {
        throw new ForbiddenError('Pull names facilities outside the sync session');
      }

      await syncManager.initiatePull(params.sessionId, {
        since,
        facilityIds,
        tablesToInclude,
        tablesForFullResync,
        deviceId: device.id,
      });
      res.json({});
    }),
  );

  // check if pull snapshot is ready, so client can poll while server asynchronously snapshots
  // changes to pull (which can also be blocked by another sync session finishing its persist phase)
  syncRoutes.get(
    '/:sessionId/pull/ready',
    asyncHandler(async (req, res) => {
      const { params } = req;
      const { sessionId } = params;
      const ready = await syncManager.checkPullReady(sessionId);
      res.json(ready);
    }),
  );

  // count the outgoing changes for a session, and grab the sync tick the pull snapshots up until
  syncRoutes.get(
    '/:sessionId/pull/metadata',
    asyncHandler(async (req, res) => {
      const { params } = req;
      const { totalToPull, pullUntil } = await syncManager.fetchPullMetadata(params.sessionId);
      res.json({ totalToPull, pullUntil });
    }),
  );

  // pull changes down to facility
  syncRoutes.get(
    '/:sessionId/pull',
    asyncHandler(async (req, res) => {
      const { query, params } = req;
      const { sessionId } = params;
      const { fromId, limit = '100' } = query;
      const changes = await syncManager.getOutgoingChanges(sessionId, {
        fromId,
        limit: parseInt(limit, 10),
      });
      log.info(`GET /pull : returned ${changes.length} changes`);
      res.json(changes);
    }),
  );

  // push changes in from facility
  syncRoutes.post(
    '/:sessionId/push',
    asyncHandler(async (req, res) => {
      const { params, body } = req;
      const { sessionId } = params;
      const { changes } = body;
      await syncManager.addIncomingChanges(sessionId, changes);
      log.info(`POST to ${sessionId} : ${changes.length} records`);
      res.json({});
    }),
  );

  // mark push completed, so server will persist changes to db
  syncRoutes.post(
    '/:sessionId/push/complete',
    asyncHandler(async (req, res) => {
      const { params, body, device } = req;
      const { sessionId } = params;
      const { tablesToInclude } = body;
      await syncManager.completePush(sessionId, device.id, tablesToInclude);
      res.json({});
    }),
  );

  // check if push is complete, so client can poll while server asynchronously persists changes
  syncRoutes.get(
    '/:sessionId/push/complete',
    asyncHandler(async (req, res) => {
      const { params } = req;
      const { sessionId } = params;
      const isComplete = await syncManager.checkPushComplete(sessionId);
      res.json(isComplete);
    }),
  );

  const postErrorBodySchema = z.object({
    error: z.string(),
  });
  // mark session as errored, so server will record the error and cancel the sync
  syncRoutes.post(
    '/:sessionId/error',
    asyncHandler(async (req, res) => {
      const { params } = req;
      const { sessionId } = params;
      const { error } = await postErrorBodySchema.parseAsync(req.body);

      await syncManager.endSession(sessionId, error);
      res.json({});
    }),
  );

  // end session
  syncRoutes.delete(
    '/:sessionId',
    asyncHandler(async (req, res) => {
      const { params } = req;
      const { sessionId } = params;
      await syncManager.endSession(sessionId);
      res.json({});
    }),
  );

  return syncRoutes;
};
