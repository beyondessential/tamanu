import { io } from 'socket.io-client';

import { WS_PATH } from '@tamanu/constants';
import { log } from '@tamanu/shared/services/logging';
import { getSyncConfig } from '../serverConfig';
import { CentralServerConnection } from '../sync/CentralServerConnection';
import { getSyncSettings } from '../sync/syncSettings';

// spec: CWS#facility-server-connection
const CENTRAL_SOCKET_SEND_TIMEOUT_MS = 30_000;

const NOOP_CLIENT_SERVICE = /** @type {const} */ ({
  emit: async () => {},
});

/**
 * Central sends the facility server nothing over the socket, so there is only a connection while
 * a message is on its way to central. A connection held open would be retried indefinitely
 * against a central whose socket is turned off.
 *
 * @param {{ deviceId: string }} injector
 */
export const defineWebsocketClientService = ({ deviceId }) => {
  // No host until the server is configured — nothing to connect to, so no-op.
  const { host } = getSyncConfig();
  if (!host) {
    return NOOP_CLIENT_SERVICE;
  }

  const url = new URL(host);
  const client = io(url.toString(), {
    path: WS_PATH,
    transports: ['websocket', 'webtransport'],
    autoConnect: false,
  });

  // Central only accepts connections from clients that hold an access token. A connection to
  // central that already holds one refreshes it, retrying on the sync backoff, where a new one
  // makes a single login attempt.
  const logIn = async () => {
    const centralServer = new CentralServerConnection({ deviceId });
    await centralServer.connect(false, getSyncSettings().timeout);
    client.auth = { token: centralServer.getToken() };
  };

  let pendingSendCount = 0;

  // spec: CWS#facility-server-connection
  /**
   * Resolves once central has acknowledged the message or the wait for it has ended. A message
   * central doesn't acknowledge in time is dropped rather than held for a later connection.
   */
  const emit = async (eventName, ...args) => {
    pendingSendCount++;
    try {
      if (!client.active) {
        await logIn();
        // Another message may have opened the connection while this one was logging in
        if (!client.active) client.connect();
      }
      await client.timeout(CENTRAL_SOCKET_SEND_TIMEOUT_MS).emitWithAck(eventName, ...args);
    } catch (error) {
      // The arguments can carry patient data, so log only what failed
      log.warn(`Could not send ${eventName} over the central server’s socket: ${error.message}`);
    } finally {
      pendingSendCount--;
      // Disconnecting on purpose also ends any attempts to connect that are still under way
      if (pendingSendCount === 0) client.disconnect();
    }
  };

  return { emit };
};
