import { createServer } from 'http';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Server } from 'socket.io';
import { io } from 'socket.io-client';
import { WS_EVENTS, WS_PATH } from '@tamanu/constants';
import { log } from '@tamanu/shared/services/logging';

import { getSyncConfig } from '../../app/serverConfig';
import { CentralServerConnection } from '../../app/sync/CentralServerConnection';
import { defineWebsocketClientService } from '../../app/services/websocketClientService';

vi.mock('socket.io-client', () => ({ io: vi.fn() }));
vi.mock('../../app/serverConfig', () => ({ getSyncConfig: vi.fn() }));
vi.mock('../../app/sync/CentralServerConnection', () => ({ CentralServerConnection: vi.fn() }));
vi.mock('../../app/sync/syncSettings', () => ({ getSyncSettings: () => ({ timeout: 10_000 }) }));

const SEND_TIMEOUT_MS = 30_000;
const CONTACT = { id: 'contact-1', name: 'Not for the logs' };

describe('the facility server socket to central', () => {
  // Records the order of the login, the connection and the messages
  const calls = [];
  // One per message sent, so a test decides when and how central answers
  const acknowledgements = [];
  let client;
  let logIn;

  beforeEach(() => {
    vi.resetAllMocks();
    calls.length = 0;
    acknowledgements.length = 0;

    getSyncConfig.mockReturnValue({ host: 'https://central.example.com' });

    logIn = vi.fn(async () => void calls.push('log in'));
    CentralServerConnection.mockImplementation(function () {
      this.connect = logIn;
      this.getToken = () => 'token';
    });

    client = {
      active: false,
      connect: vi.fn(() => {
        client.active = true;
        calls.push('connect');
      }),
      disconnect: vi.fn(() => {
        client.active = false;
        calls.push('disconnect');
      }),
      timeout: vi.fn(timeoutMs => ({
        emitWithAck: (eventName, ...args) => {
          calls.push(['emit', timeoutMs, eventName, ...args]);
          return new Promise((resolve, reject) => {
            acknowledgements.push({ resolve, reject });
          });
        },
      })),
    };
    io.mockReturnValue(client);
    vi.spyOn(log, 'warn').mockImplementation(() => {});
  });

  const messageSent = () => vi.waitFor(() => expect(acknowledgements).toHaveLength(1));

  it('holds no connection while there is nothing to send', () => {
    defineWebsocketClientService({ deviceId: 'device-1' });

    expect(io).toHaveBeenCalledExactlyOnceWith(
      'https://central.example.com/',
      expect.objectContaining({ autoConnect: false }),
    );
    expect(logIn).not.toHaveBeenCalled();
    expect(client.connect).not.toHaveBeenCalled();
  });

  it('logs in and connects before sending a message', async () => {
    const { emit } = defineWebsocketClientService({ deviceId: 'device-1' });

    const sending = emit(WS_EVENTS.PATIENT_CONTACT_INSERT, CONTACT);
    await messageSent();

    expect(logIn).toHaveBeenCalledExactlyOnceWith(false, 10_000);
    expect(calls).toEqual([
      'log in',
      'connect',
      ['emit', SEND_TIMEOUT_MS, WS_EVENTS.PATIENT_CONTACT_INSERT, CONTACT],
    ]);

    acknowledgements[0].resolve({ stored: true });
    await sending;
  });

  it('disconnects once central has acknowledged the message', async () => {
    const { emit } = defineWebsocketClientService({ deviceId: 'device-1' });

    const sending = emit(WS_EVENTS.PATIENT_CONTACT_INSERT, CONTACT);
    await messageSent();
    expect(client.disconnect).not.toHaveBeenCalled();

    acknowledgements[0].resolve({ stored: true });
    await sending;

    expect(client.disconnect).toHaveBeenCalledOnce();
    expect(log.warn).not.toHaveBeenCalled();
  });

  it('disconnects when central does not acknowledge the message in time', async () => {
    const { emit } = defineWebsocketClientService({ deviceId: 'device-1' });

    const sending = emit(WS_EVENTS.PATIENT_CONTACT_INSERT, CONTACT);
    await messageSent();
    acknowledgements[0].reject(new Error('operation has timed out'));

    await expect(sending).resolves.toBeUndefined();
    expect(client.disconnect).toHaveBeenCalledOnce();
    expect(log.warn).toHaveBeenCalledOnce();
    expect(log.warn.mock.calls[0][0]).toContain('operation has timed out');
    expect(JSON.stringify(log.warn.mock.calls[0])).not.toContain(CONTACT.name);
  });

  it('sends nothing and connects to nothing when it cannot log in', async () => {
    logIn.mockRejectedValue(new Error('central is down'));
    const { emit } = defineWebsocketClientService({ deviceId: 'device-1' });

    await expect(emit(WS_EVENTS.PATIENT_CONTACT_INSERT, CONTACT)).resolves.toBeUndefined();

    expect(client.connect).not.toHaveBeenCalled();
    expect(acknowledgements).toHaveLength(0);
    expect(log.warn).toHaveBeenCalledOnce();
  });

  it('shares one connection between messages that overlap', async () => {
    const { emit } = defineWebsocketClientService({ deviceId: 'device-1' });

    const sendingFirst = emit(WS_EVENTS.PATIENT_CONTACT_INSERT, CONTACT);
    const sendingSecond = emit(WS_EVENTS.PATIENT_CONTACT_INSERT, CONTACT);
    await vi.waitFor(() => expect(acknowledgements).toHaveLength(2));
    expect(client.connect).toHaveBeenCalledOnce();

    acknowledgements[0].resolve({ stored: true });
    await sendingFirst;
    expect(client.disconnect).not.toHaveBeenCalled();

    acknowledgements[1].resolve({ stored: true });
    await sendingSecond;
    expect(client.disconnect).toHaveBeenCalledOnce();
  });

  it('connects again for a message sent after the last connection closed', async () => {
    const { emit } = defineWebsocketClientService({ deviceId: 'device-1' });

    const sendingFirst = emit(WS_EVENTS.PATIENT_CONTACT_INSERT, CONTACT);
    await messageSent();
    acknowledgements[0].resolve({ stored: true });
    await sendingFirst;

    const sendingSecond = emit(WS_EVENTS.PATIENT_CONTACT_INSERT, CONTACT);
    await vi.waitFor(() => expect(acknowledgements).toHaveLength(2));
    acknowledgements[1].resolve({ stored: true });
    await sendingSecond;

    expect(client.connect).toHaveBeenCalledTimes(2);
    expect(client.disconnect).toHaveBeenCalledTimes(2);
    // A connection to central that holds a token would refresh it on the sync backoff
    expect(CentralServerConnection).toHaveBeenCalledTimes(2);
    expect(client.auth).toEqual({ token: 'token' });
  });

  it('does nothing while the facility server has no central server to connect to', async () => {
    getSyncConfig.mockReturnValue({});

    const { emit } = defineWebsocketClientService({ deviceId: 'device-1' });
    await emit(WS_EVENTS.PATIENT_CONTACT_INSERT, CONTACT);

    expect(io).not.toHaveBeenCalled();
    expect(CentralServerConnection).not.toHaveBeenCalled();
  });
});

// The cases above stand in for socket.io. These run its client against a server, as what the
// service promises rests on how socket.io treats a refusal, a failed attempt and a timed-out send.
describe('the facility server socket to central, over a connection', () => {
  const OTHER_CONTACT = { id: 'contact-2', name: 'Also not for the logs' };
  let httpServer;
  let socketServer;

  beforeEach(async () => {
    vi.resetAllMocks();
    const { io: connectForReal } = await vi.importActual('socket.io-client');
    io.mockImplementation(connectForReal);
    CentralServerConnection.mockImplementation(function () {
      this.connect = async () => {};
      this.getToken = () => 'token';
    });
    vi.spyOn(log, 'warn').mockImplementation(() => {});

    socketServer = null;
    httpServer = createServer();
    await new Promise(resolve => {
      httpServer.listen(0, '127.0.0.1', resolve);
    });
    getSyncConfig.mockReturnValue({ host: `http://127.0.0.1:${httpServer.address().port}` });
  });

  afterEach(async () => {
    vi.useRealTimers();
    // A test that failed mid-send leaves its client connected, which would hold the server open
    io.mock.results[0]?.value?.disconnect();
    await new Promise(resolve => {
      (socketServer ?? httpServer).close(resolve);
    });
  });

  // The wait for an acknowledgement and socket.io's retries run on timers it takes when the
  // client is made, so this comes before the service is defined
  const holdTimers = () => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

  const defineService = () => {
    const service = defineWebsocketClientService({ deviceId: 'device-1' });
    return { ...service, client: io.mock.results[0].value };
  };

  /** Central as a socket.io server, recording the messages it is sent */
  const startSocketServer = () => {
    const received = [];
    socketServer = new Server(httpServer, { path: WS_PATH });
    socketServer.on('connection', socket => {
      socket.on(WS_EVENTS.PATIENT_CONTACT_INSERT, (payload, acknowledge) => {
        received.push({ token: socket.handshake.auth.token, payload });
        acknowledge({ stored: true });
      });
    });
    return received;
  };

  const countOpenConnections = () =>
    new Promise((resolve, reject) => {
      httpServer.getConnections((error, count) => (error ? reject(error) : resolve(count)));
    });

  // An attempt cut short by the disconnection can still be on its way to the server
  const untilNoConnectionIsOpen = () =>
    vi.waitFor(async () => expect(await countOpenConnections()).toBe(0));

  it('sends the token it logged in for and disconnects once central acknowledges', async () => {
    const received = startSocketServer();
    const { emit, client } = defineService();

    await emit(WS_EVENTS.PATIENT_CONTACT_INSERT, CONTACT);

    expect(received).toEqual([{ token: 'token', payload: CONTACT }]);
    expect(client.active).toBe(false);
    await vi.waitFor(() => expect(socketServer.engine.clientsCount).toBe(0));
    expect(log.warn).not.toHaveBeenCalled();
  });

  it('drops a message whose connection central refused, rather than sending it later', async () => {
    const received = startSocketServer();
    let isRefusing = true;
    socketServer.use((socket, next) => next(isRefusing ? new Error('Token refused') : undefined));
    holdTimers();
    const { emit, client } = defineService();

    const refusal = new Promise(resolve => {
      client.once('connect_error', resolve);
    });
    const sending = emit(WS_EVENTS.PATIENT_CONTACT_INSERT, CONTACT);
    await refusal;
    // socket.io closes a socket the server refuses, and nothing retries it
    expect(client.active).toBe(false);
    expect(client.sendBuffer).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(SEND_TIMEOUT_MS);
    await sending;
    expect(client.sendBuffer).toHaveLength(0);
    expect(log.warn).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining('operation has timed out'),
    );

    isRefusing = false;
    await emit(WS_EVENTS.PATIENT_CONTACT_INSERT, OTHER_CONTACT);
    expect(received).toEqual([{ token: 'token', payload: OTHER_CONTACT }]);
    expect(client.active).toBe(false);
  });

  it('stops asking a central whose socket is turned off once the wait ends', async () => {
    // With no socket server, central answers an attempt to connect as an ordinary request
    let requestCount = 0;
    httpServer.on('request', (request, response) => {
      requestCount++;
      response.writeHead(400).end();
    });
    holdTimers();
    const { emit, client } = defineService();
    expect(requestCount).toBe(0);

    const firstFailure = new Promise(resolve => {
      client.once('connect_error', resolve);
    });
    const sending = emit(WS_EVENTS.PATIENT_CONTACT_INSERT, CONTACT);
    await firstFailure;
    // socket.io retries a connection that failed to open
    expect(client.active).toBe(true);

    await vi.advanceTimersByTimeAsync(SEND_TIMEOUT_MS);
    await sending;
    expect(client.active).toBe(false);
    expect(client.sendBuffer).toHaveLength(0);

    await untilNoConnectionIsOpen();
    const requestCountWhenDropped = requestCount;
    expect(requestCountWhenDropped).toBeGreaterThan(0);

    await vi.advanceTimersByTimeAsync(10 * 60_000);
    await untilNoConnectionIsOpen();
    expect(requestCount).toBe(requestCountWhenDropped);
  });
});
