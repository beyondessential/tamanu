import { CentralConnectionStatus } from '~/types';
import {
  AuthenticationError,
  generalErrorMessage,
  invalidTokenMessage,
  OutdatedVersionError,
} from '../error';
import { CentralServerConnection } from './CentralServerConnection';
import axios from 'axios';
import { sleepAsync } from './utils';
import { DEFAULT_SYNC_MAX_UNREACHABLE_DURATION_MS } from './constants';
import { ERROR_TYPE, Problem, RemoteUnreachableError } from '@tamanu/errors';
import { getStorageEncryptionStatus } from '../securityInfo';

jest.mock('~/infra/db', () => ({
  Database: {
    client: {
      query: jest.fn(),
    },
  },
}));

jest.mock('./utils', () => ({
  ...jest.requireActual('./utils'),
  sleepAsync: jest.fn(),
}));

// callWithBackoff imports sleepAsync directly, so the mock of ./utils above doesn't reach it
jest.mock('./utils/sleepAsync', () => ({
  sleepAsync: jest.fn(),
}));

jest.mock('axios');
// the automock would stub the real header class that the waking-central cases need
const { AxiosHeaders } = jest.requireActual<typeof import('axios')>('axios');

jest.mock('uuid', () => ({
  v4: jest.fn().mockReturnValue('test-device-id'),
}));

jest.mock('/root/package.json', () => ({
  version: 'test-version',
}));

jest.mock('../securityInfo', () => ({
  getStorageEncryptionStatus: jest.fn().mockResolvedValue({ status: 3, statusText: 'ACTIVE' }),
}));

const mockAxiosRequest = jest.fn();
const mockSleepAsync = sleepAsync as jest.MockedFunction<any>;

const mockSessionId = 'test-session-id';
const mockHost = 'http://test-host';

const retryThroughNetworkDrops = {
  backoff: { maxRetryDurationMs: DEFAULT_SYNC_MAX_UNREACHABLE_DURATION_MS },
};

// the shape of the error axios rejects with when the connection drops before a response arrives
const networkError = () => ({ code: 'ERR_NETWORK', message: 'Network Error' });

const getHeadersWithToken = (token: string): any => ({
  Authorization: `Bearer ${token}`,
  Accept: 'application/json',
  'X-Tamanu-Client': 'Tamanu Mobile',
  'X-Version': 'test-version',
});

describe('CentralServerConnection', () => {
  let centralServerConnection: CentralServerConnection;

  beforeEach(() => {
    (axios.create as unknown as jest.Mock).mockReturnValue({ request: mockAxiosRequest });
    mockAxiosRequest.mockReset();
    centralServerConnection = new CentralServerConnection();
    centralServerConnection.emitter = {
      emit: jest.fn(),
    };
    centralServerConnection.connect(mockHost);
    jest.clearAllMocks();
  });

  describe('endSyncSession', () => {
    it('should call delete with correct parameters', async () => {
      const fetchSpy = jest.spyOn(centralServerConnection, 'fetch').mockResolvedValue(null);
      await centralServerConnection.endSyncSession(mockSessionId);
      expect(fetchSpy).toHaveBeenCalledWith(
        expect.stringContaining(mockSessionId),
        {},
        { method: 'DELETE', ...retryThroughNetworkDrops },
      );
    });

    it('counts the session as ended when a retry finds an earlier attempt already ended it', async () => {
      mockAxiosRequest.mockRejectedValueOnce(networkError()).mockRejectedValueOnce({
        response: { status: 410, data: { status: 410, type: ERROR_TYPE.GONE, title: 'Gone' } },
      });
      await expect(centralServerConnection.endSyncSession(mockSessionId)).resolves.toBeUndefined();
      expect(mockAxiosRequest).toHaveBeenCalledTimes(2);
    });

    it('still fails when central rejects ending the session for another reason', async () => {
      mockAxiosRequest.mockRejectedValueOnce({
        response: {
          status: 404,
          data: { status: 404, type: ERROR_TYPE.NOT_FOUND, title: 'Not found' },
        },
      });
      await expect(centralServerConnection.endSyncSession(mockSessionId)).rejects.toMatchObject({
        type: ERROR_TYPE.NOT_FOUND,
      });
      expect(mockAxiosRequest).toHaveBeenCalledTimes(1);
    });
  });
  describe('startSyncSession', () => {
    it('should call post with correct parameters', async () => {
      const pollUntilTrueSpy = jest
        .spyOn(centralServerConnection, 'pollUntilTrue')
        .mockResolvedValue(true);
      const postSpy = jest
        .spyOn(centralServerConnection, 'post')
        .mockResolvedValue({ sessionId: mockSessionId });
      const getSpy = jest
        .spyOn(centralServerConnection, 'get')
        .mockResolvedValue({ startedAtTick: 1 });
      const startSyncSessionRes = await centralServerConnection.startSyncSession({
        urgent: false,
        lastSyncedTick: -1,
      });
      expect(postSpy).toHaveBeenCalled();
      expect(pollUntilTrueSpy).toHaveBeenCalledWith(expect.stringContaining(mockSessionId));
      expect(getSpy).toHaveBeenCalledWith(
        expect.stringContaining(mockSessionId),
        {},
        retryThroughNetworkDrops,
      );
      expect(startSyncSessionRes).toEqual({ sessionId: mockSessionId, startedAtTick: 1 });
    });

    it('retries starting the session a few times when the connection drops, then gives up', async () => {
      mockAxiosRequest.mockRejectedValue(networkError());

      await expect(
        centralServerConnection.startSyncSession({ urgent: false, lastSyncedTick: -1 }),
      ).rejects.toBeInstanceOf(RemoteUnreachableError);
      expect(mockAxiosRequest).toHaveBeenCalledTimes(3);
    });
  });
  // spec: SYNCHK#while-central-wakes
  describe('waking central', () => {
    // axios hands the rejection's headers over as an AxiosHeaders instance
    const wakingResponse = (retryAfter?: string): object => ({
      response: {
        status: 503,
        headers: new AxiosHeaders(retryAfter === undefined ? {} : { 'retry-after': retryAfter }),
      },
    });
    const startSession = () =>
      centralServerConnection.startSyncSession({ urgent: false, lastSyncedTick: 3 });

    it('waits in line at session start, as a queued sync does', async () => {
      mockAxiosRequest.mockRejectedValueOnce(wakingResponse('4'));

      await expect(startSession()).resolves.toEqual({ status: 'centralWaking' });
      expect(mockAxiosRequest).toHaveBeenCalledTimes(1);
    });

    it('waits in line when central is waking as the token refreshes before the session', async () => {
      centralServerConnection.setToken('test-token');
      centralServerConnection.setRefreshToken('test-refresh-token');
      mockAxiosRequest
        .mockRejectedValueOnce({
          response: {
            data: { status: 401, type: ERROR_TYPE.AUTH_TOKEN_INVALID, title: 'Invalid token' },
          },
        })
        .mockRejectedValueOnce(wakingResponse('4'));

      await expect(startSession()).resolves.toEqual({ status: 'centralWaking' });
      expect(mockAxiosRequest).toHaveBeenCalledTimes(2);
    });

    it.each([
      ['without Retry-After', undefined],
      ['whose Retry-After is empty', '  '],
    ])('does not treat a 503 %s as central waking', async (_, retryAfter) => {
      // every attempt, as an unreachable central is retried
      mockAxiosRequest.mockRejectedValue(wakingResponse(retryAfter));

      await expect(startSession()).rejects.toBeInstanceOf(RemoteUnreachableError);
    });
  });
  describe('initiatePull', () => {
    it('coerces the pull count to a number, since the server sends a bigint count as a string', async () => {
      jest.spyOn(centralServerConnection, 'post').mockResolvedValue(undefined);
      jest.spyOn(centralServerConnection, 'pollUntilTrue').mockResolvedValue(true);
      jest
        .spyOn(centralServerConnection, 'get')
        .mockResolvedValue({ totalToPull: '0', pullUntil: 999 });

      const metadata = await centralServerConnection.initiatePull(mockSessionId, 100, [], []);

      expect(metadata).toEqual({ totalToPull: 0, pullUntil: 999 });
    });

    it('does not retry initiating the pull when the connection drops', async () => {
      mockAxiosRequest.mockRejectedValueOnce(networkError());

      await expect(
        centralServerConnection.initiatePull(mockSessionId, 100, [], []),
      ).rejects.toBeInstanceOf(RemoteUnreachableError);
      expect(mockAxiosRequest).toHaveBeenCalledTimes(1);
    });
  });

  describe('pull', () => {
    it('should call get with correct parameters', async () => {
      const getSpy = jest.spyOn(centralServerConnection, 'get').mockResolvedValue(null);
      await centralServerConnection.pull(mockSessionId, 1, 'test-from-id');
      expect(getSpy).toHaveBeenCalledWith(
        expect.stringContaining(mockSessionId),
        {
          fromId: 'test-from-id',
          limit: 1,
        },
        { timeout: expect.any(Number), ...retryThroughNetworkDrops },
      );
    });

    it('retries for as long as the network retry budget set on the connection', async () => {
      const getSpy = jest.spyOn(centralServerConnection, 'get').mockResolvedValue(null);
      centralServerConnection.maxUnreachableDurationMs = 30_000;
      await centralServerConnection.pull(mockSessionId, 1, 'test-from-id');
      expect(getSpy).toHaveBeenCalledWith(
        expect.stringContaining(mockSessionId),
        expect.anything(),
        {
          timeout: expect.any(Number),
          backoff: { maxRetryDurationMs: 30_000 },
        },
      );
    });

    it('retries the page when the connection drops', async () => {
      const mockRecords = [{ id: 'test-record-id' }];
      mockAxiosRequest
        .mockRejectedValueOnce(networkError())
        .mockRejectedValueOnce(networkError())
        .mockResolvedValueOnce({ data: mockRecords });

      const records = await centralServerConnection.pull(mockSessionId, 1, 'test-from-id');

      expect(records).toEqual(mockRecords);
      expect(mockAxiosRequest).toHaveBeenCalledTimes(3);
    });
  });
  describe('push', () => {
    it('should call post with correct parameters', async () => {
      const postSpy = jest.spyOn(centralServerConnection, 'post').mockResolvedValue(null);
      const mockChanges = [
        {
          id: 'test-id-1',
          recordId: 'test-record-id',
          recordType: 'test-type-1',
          data: { id: 'test-id-1' },
        },
      ];
      await centralServerConnection.push(mockSessionId, mockChanges);
      expect(postSpy).toHaveBeenCalledWith(
        expect.stringContaining(mockSessionId),
        {},
        {
          changes: mockChanges,
        },
        { compress: true, ...retryThroughNetworkDrops },
      );
    });

    it('should send large push bodies as a JSON string with Content-Encoding: gzip', async () => {
      mockAxiosRequest.mockResolvedValueOnce({ data: {} });
      // enough records to comfortably exceed the 1KB compression threshold
      const mockChanges = Array.from({ length: 50 }, (_, i) => ({
        id: `test-id-${i}`,
        recordId: `test-record-id-${i}`,
        recordType: 'test-type',
        data: { id: `test-id-${i}` },
      }));

      await centralServerConnection.push(mockSessionId, mockChanges);

      expect(mockAxiosRequest).toHaveBeenCalledTimes(1);
      const requestConfig = mockAxiosRequest.mock.calls[0][0];
      expect(requestConfig.headers).toMatchObject({
        'Content-Type': 'application/json',
        'Content-Encoding': 'gzip',
      });
      // React Native's networking layer only gzips string bodies (and strips
      // the Content-Encoding header for any other body type), so the body must
      // go out as a pre-serialised JSON string
      expect(typeof requestConfig.data).toBe('string');
      expect(JSON.parse(requestConfig.data)).toEqual({ changes: mockChanges });
    });

    it('should send small push bodies as plain JSON', async () => {
      mockAxiosRequest.mockResolvedValueOnce({ data: {} });
      const mockChanges = [
        {
          id: 'test-id-1',
          recordId: 'test-record-id',
          recordType: 'test-type-1',
          data: { id: 'test-id-1' },
        },
      ];

      await centralServerConnection.push(mockSessionId, mockChanges);

      expect(mockAxiosRequest).toHaveBeenCalledTimes(1);
      const requestConfig = mockAxiosRequest.mock.calls[0][0];
      expect(requestConfig.headers['Content-Encoding']).toBeUndefined();
      expect(requestConfig.data).toEqual({ changes: mockChanges });
    });
  });
  describe('completePush', () => {
    it('should call post with correct parameters', async () => {
      jest
        .spyOn(centralServerConnection, 'get')
        .mockResolvedValueOnce(false)
        .mockResolvedValueOnce(false)
        .mockResolvedValueOnce(true);
      const mockTablesToInclude = ['test-table-1', 'test-table-2'];
      const postSpy = jest.spyOn(centralServerConnection, 'post').mockResolvedValue(null);
      await centralServerConnection.completePush(mockSessionId, mockTablesToInclude);
      expect(postSpy).toHaveBeenCalledWith(
        expect.stringContaining(mockSessionId),
        {},
        { tablesToInclude: mockTablesToInclude, deviceId: 'mobile-test-device-id' },
      );
      expect(mockSleepAsync).toHaveBeenCalledTimes(2);
    });
  });
  describe('login', () => {
    it('should return the result of data if token, refreshToken and user are defined', async () => {
      const mockResponse = {
        token: 'test-token',
        refreshToken: 'test-refresh-token',
        user: {
          id: 'test-user-id',
        },
      };
      const postSpy = jest.spyOn(centralServerConnection, 'post').mockResolvedValue(mockResponse);
      const mockEmail = 'test@testemail.com';
      const mockPassword = 'test-password';

      const loginRes = await centralServerConnection.login(mockEmail, mockPassword);
      expect(postSpy).toHaveBeenCalledWith(
        'login',
        {},
        {
          email: mockEmail,
          password: mockPassword,
          deviceId: 'mobile-test-device-id',
          scopes: ['sync_client'],
          storageEncryption: 'ACTIVE',
        },
        {
          backoff: {
            maxAttempts: 1,
          },
        },
      );
      expect(loginRes).toEqual(mockResponse);
    });

    it('sends no storage encryption status when the device could not be asked', async () => {
      jest.mocked(getStorageEncryptionStatus).mockResolvedValueOnce(null);
      const postSpy = jest.spyOn(centralServerConnection, 'post').mockResolvedValue({
        token: 'test-token',
        refreshToken: 'test-refresh-token',
        user: { id: 'test-user-id' },
      });

      await centralServerConnection.login('test@testemail.com', 'test-password');

      expect(postSpy.mock.calls[0][2]).toMatchObject({ storageEncryption: undefined });
    });
    it('should throw an error if token, refreshToken or user are not defined', async () => {
      const mockResponseMissingRefreshToken = {
        token: 'test-token',
        user: {
          id: 'test-user-id',
        },
      };
      jest
        .spyOn(centralServerConnection, 'post')
        .mockResolvedValue(mockResponseMissingRefreshToken);
      const mockEmail = 'test@testemail.com';
      const mockPassword = 'test-password';

      await expect(centralServerConnection.login(mockEmail, mockPassword)).rejects.toThrow(
        new AuthenticationError(generalErrorMessage),
      );
    });
  });
  describe('refresh', () => {
    it('should set new token and refreshToken', async () => {
      const setTokenSpy = jest.spyOn(centralServerConnection, 'setToken');
      const setRefreshTokenSpy = jest.spyOn(centralServerConnection, 'setRefreshToken');
      const mockToken = 'test-token';
      const mockRefreshToken = 'test-refresh-token';
      const mockNewRefreshToken = 'test-new-refresh-token';

      centralServerConnection.setRefreshToken(mockRefreshToken);

      const postSpy = jest.spyOn(centralServerConnection, 'post').mockResolvedValue({
        token: mockToken,
        refreshToken: mockNewRefreshToken,
      });

      await centralServerConnection.refresh();

      expect(postSpy).toHaveBeenCalledWith(
        'refresh',
        {},
        { refreshToken: mockRefreshToken, deviceId: 'mobile-test-device-id' },
        {
          backoff: {
            maxAttempts: 1,
          },
          skipAttemptRefresh: true,
        },
      );
      expect(centralServerConnection.emitter.emit).toHaveBeenCalledWith(
        'statusChange',
        CentralConnectionStatus.Connected,
      );
      expect(setTokenSpy).toHaveBeenCalledWith(mockToken);
      expect(setRefreshTokenSpy).toHaveBeenCalledWith(mockNewRefreshToken);
    });
    it('should throw an error if token or refreshToken are not defined', async () => {
      const mockRefreshToken = 'test-refresh-token';
      jest.spyOn(centralServerConnection, 'post').mockResolvedValueOnce({
        refreshToken: mockRefreshToken,
      });

      await expect(centralServerConnection.refresh()).rejects.toThrow(
        new AuthenticationError(generalErrorMessage),
      );
    });
  });
  describe('fetch', () => {
    it('should call fetch with correct parameters', async () => {
      mockAxiosRequest.mockResolvedValueOnce({ data: 'test-result-correct' });
      const mockPath = 'test-path';
      const mockQuery = { test: 'test-query' };
      const mockConfig = { test: 'test-config-key' };
      const mockToken = 'test-token';
      const mockHeaders = getHeadersWithToken(mockToken);
      centralServerConnection.setToken(mockToken);

      const fetchRes = await centralServerConnection.fetch(mockPath, mockQuery, mockConfig);

      expect(mockAxiosRequest).toHaveBeenCalledWith(
        expect.objectContaining({
          url: `${mockHost}/api/${mockPath}`,
          params: mockQuery,
          headers: mockHeaders,
          test: 'test-config-key',
        }),
      );

      expect(fetchRes).toEqual('test-result-correct');
    });

    it('should invoke itself after invalid token and refresh endpoint', async () => {
      const refreshSpy = jest.spyOn(centralServerConnection, 'refresh');
      const fetchSpy = jest.spyOn(centralServerConnection, 'fetch');
      const mockToken = 'test-token';
      const mockRefreshToken = 'test-refresh-token';
      const mockNewToken = 'test-new-token';
      const mockNewRefreshToken = 'test-new-refresh-token';

      centralServerConnection.setToken(mockToken);
      centralServerConnection.setRefreshToken(mockRefreshToken);
      /**
       * Mock three calls to axios:
       * 1. First call to request will reject with a 401 for invalid token
       * 2. Second call will be refresh endpoint returning new tokens
       * 3. Third call will be the original request with new token
       */
      mockAxiosRequest
        .mockRejectedValueOnce({
          response: {
            data: {
              status: 401,
              type: ERROR_TYPE.AUTH_CREDENTIAL_INVALID,
              title: 'Invalid token',
            },
          },
        })
        .mockResolvedValueOnce({ data: { token: mockNewToken, refreshToken: mockNewRefreshToken } })
        .mockResolvedValueOnce({ data: 'test-result' });
      const mockPath = 'test-path';
      await centralServerConnection.fetch(mockPath, {}, {});
      expect(refreshSpy).toHaveBeenCalledTimes(1);

      expect(mockAxiosRequest).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          url: `${mockHost}/api/${mockPath}`,
          headers: getHeadersWithToken(mockToken),
        }),
      );
      expect(centralServerConnection.emitter.emit).toHaveBeenNthCalledWith(
        1,
        'statusChange',
        CentralConnectionStatus.Disconnected,
      );
      expect(mockAxiosRequest).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          url: `${mockHost}/api/refresh`,
          method: 'POST',
          headers: { ...getHeadersWithToken(mockToken), 'Content-Type': 'application/json' },
          data: {
            refreshToken: mockRefreshToken,
            deviceId: 'mobile-test-device-id',
          },
        }),
      );
      expect(centralServerConnection.emitter.emit).toHaveBeenNthCalledWith(
        2,
        'statusChange',
        CentralConnectionStatus.Connected,
      );
      expect(mockAxiosRequest).toHaveBeenNthCalledWith(
        3,
        expect.objectContaining({
          url: `${mockHost}/api/${mockPath}`,
          headers: getHeadersWithToken(mockNewToken),
        }),
      );
      // Check that the fetch would not recursively call itself again on failure post refresh
      expect(fetchSpy).toHaveBeenNthCalledWith(
        2,
        'refresh',
        {},
        {
          body: {
            refreshToken: mockRefreshToken,
            deviceId: 'mobile-test-device-id',
          },
          skipAttemptRefresh: true,
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          backoff: {
            maxAttempts: 1,
          },
        },
      );
      expect(fetchSpy).toHaveBeenNthCalledWith(
        3,
        mockPath,
        {},
        {
          skipAttemptRefresh: true,
          backoff: { maxAttempts: 3 },
          body: undefined,
          headers: undefined,
          method: 'GET',
          timeout: undefined,
        },
      );
    });

    it('should not call refresh if skipAttemptRefresh is true', async () => {
      mockAxiosRequest.mockRejectedValueOnce({
        response: {
          data: { status: 401, type: ERROR_TYPE.AUTH_TOKEN_INVALID, title: 'Invalid token' },
        },
      });
      const refreshSpy = jest.spyOn(centralServerConnection, 'refresh');
      await expect(
        centralServerConnection.fetch('test-path', {}, { skipAttemptRefresh: true }),
      ).rejects.toThrow(new AuthenticationError(invalidTokenMessage));
      expect(refreshSpy).not.toHaveBeenCalled();
    });

    it('should throw an error with updateUrl if version is outdated', async () => {
      const mockUpdateUrl = 'test-update-url';
      mockAxiosRequest.mockRejectedValueOnce({
        response: {
          data: {
            status: 400,
            type: ERROR_TYPE.CLIENT_INCOMPATIBLE,
            title: 'Client incompatible',
            'update-url': mockUpdateUrl,
          },
        },
      });
      await expect(centralServerConnection.fetch('test-path', {}, {})).rejects.toMatchObject({
        message: new OutdatedVersionError(mockUpdateUrl).message,
        updateUrl: mockUpdateUrl,
      });
    });

    describe('when the failure is not a Problem', () => {
      it('treats a dropped connection as the central server being unreachable', async () => {
        mockAxiosRequest.mockRejectedValue(networkError());
        await expect(centralServerConnection.fetch('test-path', {}, {})).rejects.toBeInstanceOf(
          RemoteUnreachableError,
        );
      });

      it('describes a dropped connection using the axios message', async () => {
        mockAxiosRequest.mockRejectedValue(networkError());
        await expect(centralServerConnection.fetch('test-path', {}, {})).rejects.toMatchObject({
          type: ERROR_TYPE.REMOTE_UNREACHABLE,
          detail: 'Network Error',
        });
      });

      it('treats a gateway error page as the central server being unreachable', async () => {
        mockAxiosRequest.mockRejectedValue({
          message: 'Request failed with status code 502',
          code: 'ERR_BAD_RESPONSE',
          response: { status: 502, data: '<html><body>Bad Gateway</body></html>' },
        });
        await expect(centralServerConnection.fetch('test-path', {}, {})).rejects.toBeInstanceOf(
          RemoteUnreachableError,
        );
      });

      it('keeps the status of a response whose body is not Problem JSON', async () => {
        mockAxiosRequest.mockRejectedValueOnce({
          message: 'Request failed with status code 500',
          code: 'ERR_BAD_RESPONSE',
          response: { status: 500, data: '<html><body>Internal Server Error</body></html>' },
        });
        await expect(centralServerConnection.fetch('test-path', {}, {})).rejects.toMatchObject({
          type: ERROR_TYPE.UNKNOWN,
          title: 'Request failed with status code 500',
          status: 500,
        });
      });
    });

    it('passes through an error response from the central server', async () => {
      mockAxiosRequest.mockRejectedValueOnce({
        response: {
          status: 404,
          data: { status: 404, type: ERROR_TYPE.NOT_FOUND, title: 'Not found' },
        },
      });
      await expect(centralServerConnection.fetch('test-path', {}, {})).rejects.toBeInstanceOf(
        Problem,
      );
    });

    it('retries a GET a few times by default when the connection drops, then gives up', async () => {
      mockAxiosRequest.mockRejectedValue(networkError());
      await expect(centralServerConnection.fetch('test-path', {}, {})).rejects.toBeInstanceOf(
        RemoteUnreachableError,
      );
      expect(mockAxiosRequest).toHaveBeenCalledTimes(3);
    });

    it('does not retry a GET whose caller asks for a single attempt', async () => {
      mockAxiosRequest.mockRejectedValue(networkError());
      await expect(
        centralServerConnection.fetch('test-path', {}, { backoff: { maxAttempts: 1 } }),
      ).rejects.toBeInstanceOf(RemoteUnreachableError);
      expect(mockAxiosRequest).toHaveBeenCalledTimes(1);
    });

    it('does not retry a POST by default when the connection drops', async () => {
      mockAxiosRequest.mockRejectedValue(networkError());
      await expect(
        centralServerConnection.fetch('test-path', {}, { method: 'POST' }),
      ).rejects.toBeInstanceOf(RemoteUnreachableError);
      expect(mockAxiosRequest).toHaveBeenCalledTimes(1);
    });

    it('does not treat a request that was never sent as the central server being unreachable', async () => {
      const cancellation = { code: 'ERR_CANCELED', message: 'canceled' };
      mockAxiosRequest.mockRejectedValueOnce(cancellation);
      await expect(
        centralServerConnection.fetch(
          'test-path',
          {},
          { backoff: retryThroughNetworkDrops.backoff },
        ),
      ).rejects.toBe(cancellation);
      expect(mockAxiosRequest).toHaveBeenCalledTimes(1);
    });

    it('tells the caller as each attempt starts', async () => {
      const onAttempt = jest.fn();
      mockAxiosRequest.mockRejectedValueOnce(networkError()).mockResolvedValueOnce({ data: {} });
      await centralServerConnection.fetch(
        'test-path',
        {},
        { backoff: retryThroughNetworkDrops.backoff, onAttempt },
      );
      expect(onAttempt).toHaveBeenCalledTimes(2);
    });
  });
});
