import axios, { type AxiosError, type AxiosHeaders, type AxiosRequestConfig } from 'axios';
import mitt from 'mitt';
import { v4 as uuidv4 } from 'uuid';

import { CAN_ACCESS_ALL_FACILITIES, DEVICE_SCOPES } from '@tamanu/constants';
import { ERROR_TYPE, Problem, RemoteUnreachableError } from '@tamanu/errors';
import { CentralConnectionStatus } from '~/types';
import { readConfig, writeConfig } from '../config';
import { getStorageEncryptionStatus } from '../securityInfo';
import {
  AuthenticationError,
  forbiddenFacilityMessage,
  generalErrorMessage,
  invalidDeviceMessage,
  invalidTokenMessage,
  OutdatedVersionError,
} from '../error';
import type { FetchOptions, LoginResponse, SyncRecord } from './types';
import { callWithBackoff, sleepAsync } from './utils';
import { compressibleRequestBody } from './utils/compressibleRequestBody';
import { DEFAULT_SYNC_MAX_UNREACHABLE_DURATION_MS } from './constants';
import { version } from '/root/package.json';

interface PullMetadataResponse {
  /** A Postgres `count(*)` is a bigint, which arrives serialised as a string */
  totalToPull: string;
  pullUntil: number;
}

interface RefreshResponse {
  token?: string;
  refreshToken?: string;
}

const API_PREFIX = 'api';

/**
 * Statuses a proxy or gateway in front of the central server responds with when it can't reach it.
 * A 503 carrying `Retry-After` is a waking central instead, which is diagnosed before these.
 */
const GATEWAY_ERROR_STATUSES = new Set([502, 503, 504]);

/** Codes axios gives a request that was sent but got no response: the connection dropped or timed out */
const NO_RESPONSE_ERROR_CODES = new Set(['ERR_NETWORK', 'ECONNABORTED', 'ETIMEDOUT']);

/**
 * Central answered `503 Service Unavailable` with a `Retry-After` header, as it does while it is
 * waking from sleep.
 * spec: SYNCHK#while-central-wakes
 */
export class CentralWakingError extends Error {
  constructor() {
    super('Central server is waking up and not ready yet');
    this.name = 'CentralWakingError';
  }
}

const diagnoseProblem = (err: AxiosError, isLogin: boolean): Error => {
  if (!err.response) {
    if (NO_RESPONSE_ERROR_CODES.has(err.code)) {
      return new RemoteUnreachableError(err.message).withCause(err);
    }
    // the request never went out (e.g. it was cancelled or couldn't be built), so retrying won't help
    return err;
  }

  // a bare 503 (overloaded central, empty proxy) falls through to the gateway statuses below
  const retryAfter = (err.response.headers as AxiosHeaders | undefined)?.get('retry-after');
  if (err.response.status === 503 && typeof retryAfter === 'string' && retryAfter.trim()) {
    return new CentralWakingError();
  }

  const problem = Problem.fromJSON(err.response.data || {});

  if (!problem) {
    // React Native's XHR has no statusText, so describe the failure from axios instead
    if (GATEWAY_ERROR_STATUSES.has(err.response.status)) {
      return new RemoteUnreachableError(err.message).withCause(err);
    }
    return new Problem(ERROR_TYPE.UNKNOWN, err.message, err.response.status);
  }

  if (problem.type === ERROR_TYPE.AUTH_QUOTA_EXCEEDED) {
    return new AuthenticationError(invalidDeviceMessage);
  }

  // Auth login errors are handled down the line as we need to access data from the problem object
  if (problem.type.startsWith(ERROR_TYPE.AUTH) && !isLogin) {
    return new AuthenticationError(invalidTokenMessage);
  }

  if (problem.type === ERROR_TYPE.CLIENT_INCOMPATIBLE) {
    return new OutdatedVersionError(problem.extra.get('update-url'));
  }

  console.error('Response had non-OK value', problem);
  return problem;
};

export class CentralServerConnection {
  host: string;
  deviceId: string;

  token: string | null;
  refreshToken: string | null;

  emitter = mitt();
  client = axios.create({
    timeout: 45 * 1000,
  });

  /**
   * How long a request that is safe to repeat keeps retrying while the central server is
   * unreachable. The sync manager sets this from the mobileSync settings before each sync.
   */
  maxUnreachableDurationMs = DEFAULT_SYNC_MAX_UNREACHABLE_DURATION_MS;

  /**
   * Retry requests that are safe to repeat through a network drop, so a brief outage doesn't throw
   * away a sync that may have been running for a long time
   */
  private get retryThroughNetworkDrops() {
    return { maxRetryDurationMs: this.maxUnreachableDurationMs };
  }

  async connect(host: string): Promise<void> {
    this.host = host;
    this.deviceId = await readConfig('deviceId');

    if (!this.deviceId) {
      this.deviceId = `mobile-${uuidv4()}`;
      await writeConfig('deviceId', this.deviceId);
    }
  }

  async fetch(
    path: string,
    query: Record<string, string | number | boolean>,
    {
      method = 'GET',
      // a GET is safe to repeat, so it gets a few attempts to ride out a blip. Anything else only
      // retries where a caller knows the request is safe to repeat
      backoff = { maxAttempts: method === 'GET' ? 3 : 1 },
      onAttempt,
      skipAttemptRefresh,
      timeout,
      headers: extraHeaders,
      body,
      ...rest
    }: FetchOptions = {},
  ): Promise<unknown> {
    if (!this.host) {
      throw new AuthenticationError('CentralServerConnection.fetch: not connected to a host yet');
    }
    const url = `${this.host}/${API_PREFIX}/${path}`;
    const headers = {
      Authorization: `Bearer ${this.token}`,
      Accept: 'application/json',
      'X-Tamanu-Client': 'Tamanu Mobile',
      'X-Version': version,
      ...(extraHeaders || {}),
    };
    const isLogin = path.startsWith('login');
    try {
      const response = await callWithBackoff(async () => {
        onAttempt?.();
        const configAxios: AxiosRequestConfig = {
          url,
          method,
          headers,
          timeout,
          params: query,
          data: body,
          ...rest,
        };
        try {
          const { data } = await this.client.request(configAxios);
          return data;
        } catch (e) {
          const problem = diagnoseProblem(e as AxiosError, isLogin);
          throw problem;
        }
      }, backoff);
      return response;
    } catch (err) {
      // Handle sync disconnection and attempt refresh if possible
      if (err instanceof AuthenticationError && !isLogin) {
        this.emitter.emit('statusChange', CentralConnectionStatus.Disconnected);
        if (this.refreshToken && !skipAttemptRefresh) {
          await this.refresh();
          // Ensure that we don't get stuck in a loop of refreshes if the refresh token is invalid
          const updatedConfig: FetchOptions = {
            backoff,
            onAttempt,
            skipAttemptRefresh: true,
            timeout,
            headers: extraHeaders,
            method,
            body,
            ...rest,
          };
          return this.fetch(path, query, updatedConfig);
        }
      }
      // Any call the server turns away for the app's version starts the update, not only login,
      // which already emits through throwError
      if (err instanceof OutdatedVersionError && !isLogin) {
        this.emitter.emit('error', err);
      }
      throw err;
    }
  }

  async get<T>(
    path: string,
    query: Record<string, string | number | boolean>,
    options?: FetchOptions,
  ): Promise<T> {
    return this.fetch(path, query, { ...options, method: 'GET' }) as Promise<T>;
  }

  async post<T>(
    path: string,
    query: Record<string, string | number>,
    body,
    options?: FetchOptions,
  ): Promise<T> {
    const { compress, ...restOptions } = options ?? {};
    const headers = { 'Content-Type': 'application/json', ...(restOptions.headers || {}) };
    let outgoingBody = body;
    if (compress) {
      // send the body as a pre-serialised JSON string with Content-Encoding:
      // gzip — React Native's native networking layer gzips string bodies with
      // that header set, and body-parser on the central server inflates them;
      // small bodies come back null and are sent as plain JSON
      const compressible = compressibleRequestBody(body);
      if (compressible !== null) {
        outgoingBody = compressible;
        headers['Content-Encoding'] = 'gzip';
      }
    }
    return this.fetch(path, query, {
      ...restOptions,
      method: 'POST',
      headers,
      body: outgoingBody,
    }) as Promise<T>;
  }

  async delete(path: string, query: Record<string, string | number>) {
    return this.fetch(path, query, { method: 'DELETE' });
  }

  async pollUntilTrue(endpoint: string): Promise<unknown> {
    // poll the provided endpoint until we get a valid response
    const waitTime = 1000; // retry once per second
    const maxAttempts = 60 * 60 * 12; // for a maximum of 12 hours
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const response = await this.get(endpoint, {}, { backoff: this.retryThroughNetworkDrops });
      if (response) {
        return response;
      }
      await sleepAsync(waitTime);
    }
    throw new Error(`Did not get a truthy response after ${maxAttempts} attempts for ${endpoint}`);
  }

  async startSyncSession({ urgent, lastSyncedTick }: { urgent: boolean; lastSyncedTick: number }) {
    const facilityId = await readConfig('facilityId', '');

    // start a sync session (or refresh our position in the queue)
    const { sessionId, status } = (await this.post(
      'sync',
      {},
      {
        urgent,
        lastSyncedTick,
        facilityIds: [facilityId],
        deviceId: this.deviceId,
        isMobile: true,
      },
      // safe to repeat: central closes any session this device left open before starting a new one.
      // Only a few attempts, to ride out a blip: there's no session to keep alive yet, and the next
      // scheduled sync tries again
      { backoff: { maxAttempts: 3 } },
    ).catch((error: unknown) => {
      // a waking central, whether it answers the session start or the token refresh before it,
      // cannot start a session yet, so wait in line as a queued sync does
      if (error instanceof CentralWakingError) return { status: 'centralWaking' };
      throw error;
    })) as { sessionId?: string; status?: string };

    if (!sessionId) {
      // we're waiting in a queue
      return { status };
    }

    // then, poll the sync/:sessionId/ready endpoint until we get a valid response
    // this is because POST /sync (especially the tickTockGlobalClock action) might get blocked
    // and take a while if the central server is concurrently persist records from another client
    await this.pollUntilTrue(`sync/${sessionId}/ready`);

    // finally, fetch the new tick from starting the session
    const { startedAtTick } = (await this.get(
      `sync/${sessionId}/metadata`,
      {},
      { backoff: this.retryThroughNetworkDrops },
    )) as { startedAtTick: number };

    return { sessionId, startedAtTick };
  }

  async endSyncSession(sessionId: string): Promise<void> {
    try {
      // safe to repeat: ending a session twice changes nothing on central, which answers the
      // repeat with 410 Gone
      await this.fetch(
        `sync/${sessionId}`,
        {},
        { method: 'DELETE', backoff: this.retryThroughNetworkDrops },
      );
    } catch (error) {
      // An earlier attempt ended the session but its response was lost. Central only answers Gone
      // for a session that ended cleanly, which only this request does: one that ended with an
      // error is reported as that error instead
      if (error instanceof Problem && error.type === ERROR_TYPE.GONE) {
        console.warn(
          `CentralServerConnection.endSyncSession(): Session ${sessionId} had already ended`,
        );
        return;
      }
      throw error;
    }
  }

  async markSessionErrored(sessionId: string, error: string): Promise<unknown> {
    return this.post(`sync/${sessionId}/error`, {}, { error });
  }

  async initiatePull(
    sessionId: string,
    since: number,
    tableNames: string[],
    tablesForFullResync: string[],
  ): Promise<{ totalToPull: number; pullUntil: number }> {
    const facilityId = await readConfig('facilityId', '');
    const body = {
      since,
      facilityIds: [facilityId],
      tablesToInclude: tableNames,
      tablesForFullResync,
      deviceId: this.deviceId,
    };
    // not retried: central errors the session if the snapshot it started is still being built
    await this.post(`sync/${sessionId}/pull/initiate`, {}, body, {});

    // poll the pull/ready endpoint until we get a valid response - it takes a while for
    // pull/initiate to finish populating the snapshot of changes
    await this.pollUntilTrue(`sync/${sessionId}/pull/ready`);

    // finally, fetch the count of changes to pull and sync tick the pull runs up until
    const { totalToPull, pullUntil } = await this.get<PullMetadataResponse>(
      `sync/${sessionId}/pull/metadata`,
      {},
      { backoff: this.retryThroughNetworkDrops },
    );
    return { totalToPull: Number.parseInt(totalToPull, 10), pullUntil };
  }

  async pull(
    sessionId: string,
    limit = 100,
    fromId?: string,
    onAttempt?: () => void,
  ): Promise<SyncRecord[]> {
    const query: { limit: number; fromId?: string } = { limit };
    if (fromId) {
      query.fromId = fromId;
    }
    return await this.get<SyncRecord[]>(`sync/${sessionId}/pull`, query, {
      // allow 5 minutes for the sync pull as it can take a while
      // (the full 5 minutes would be pretty unusual! but just to be safe)
      timeout: 5 * 60 * 1000,
      // safe to repeat: pages are read from the session's snapshot by cursor
      backoff: this.retryThroughNetworkDrops,
      onAttempt,
    });
  }

  async push(sessionId: string, changes, onAttempt?: () => void): Promise<unknown> {
    return this.post(
      `sync/${sessionId}/push`,
      {},
      { changes },
      // Safe to repeat:
      // - a page whose response was lost lands twice in the session’s snapshot; and
      // - central persists both copies to the same result (creates are deduped by id, and a
      //   repeated update merges to the same values). Facility servers retry pushes the same way.
      { compress: true, backoff: this.retryThroughNetworkDrops, onAttempt },
    );
  }

  async completePush(sessionId: string, tablesToInclude: string[]): Promise<void> {
    // first off, mark the push as complete on central
    // not retried: a repeat would persist the pushed records again
    await this.post(
      `sync/${sessionId}/push/complete`,
      {},
      { tablesToInclude, deviceId: this.deviceId },
    );

    // now poll the complete check endpoint until we get a valid response - it takes a while for
    // the pushed changes to finish persisting to the central database
    const waitTime = 1000; // retry once per second
    const maxAttempts = 60 * 60 * 12; // for a maximum of 12 hours
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const isComplete = await this.get(
        `sync/${sessionId}/push/complete`,
        {},
        { backoff: this.retryThroughNetworkDrops },
      );
      if (isComplete) {
        return;
      }
      await sleepAsync(waitTime);
    }
    throw new Error(`Could not fetch if push has been completed after ${maxAttempts} attempts`);
  }

  setToken(token: string): void {
    this.token = token;
  }

  clearToken(): void {
    this.token = null;
  }

  setRefreshToken(refreshToken: string): void {
    this.refreshToken = refreshToken;
  }

  clearRefreshToken(): void {
    this.refreshToken = null;
  }

  throwError(err: Error): never {
    // emit error after throwing
    setTimeout(() => {
      this.emitter.emit('error', err);
    }, 1);
    throw err;
  }

  async refresh(): Promise<void> {
    const data = await this.post<RefreshResponse>(
      'refresh',
      {},
      { refreshToken: this.refreshToken, deviceId: this.deviceId },
      { skipAttemptRefresh: true, backoff: { maxAttempts: 1 } },
    );
    if (!data.token || !data.refreshToken) {
      // auth failed in some other regard
      console.warn('Token refresh failed with an inexplicable error', data);
      throw new AuthenticationError(generalErrorMessage);
    }
    this.setRefreshToken(data.refreshToken);
    this.setToken(data.token);
    this.emitter.emit('statusChange', CentralConnectionStatus.Connected);
  }

  async login(email: string, password: string): Promise<LoginResponse> {
    try {
      const storageEncryption = (await getStorageEncryptionStatus())?.statusText;
      const data = await this.post<LoginResponse>(
        'login',
        {},
        {
          email,
          password,
          deviceId: this.deviceId,
          scopes: [DEVICE_SCOPES.SYNC_CLIENT],
          storageEncryption,
        },
        { backoff: { maxAttempts: 1 } },
      );

      const facilityId = await readConfig('facilityId', '');
      const { token, refreshToken, user, allowedFacilities } = data;
      if (
        facilityId &&
        allowedFacilities !== CAN_ACCESS_ALL_FACILITIES &&
        !allowedFacilities.map(f => f.id).includes(facilityId)
      ) {
        console.warn('User doesnt have permission for this facility: ', facilityId);
        throw new AuthenticationError(forbiddenFacilityMessage);
      }

      if (!token || !refreshToken || !user) {
        // auth failed in some other regard
        console.warn('Auth failed with an inexplicable error', data);
        throw new AuthenticationError(generalErrorMessage);
      }
      this.emitter.emit('statusChange', CentralConnectionStatus.Connected);
      return data;
    } catch (err) {
      this.throwError(err);
    }
  }

  async setFacility(facilityId: string): Promise<{ settings: object }> {
    return this.post<{ settings: object }>('setFacility', {}, { facilityId });
  }
}
