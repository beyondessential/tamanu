import config from 'config';
import { get as lodashGet } from 'es-toolkit/compat';
import { CONFIG_TO_SECRET_SETTINGS } from '@tamanu/settings';
import { promises as fs } from 'fs';
import path from 'path';
import { promisify } from 'util';
import readSync from 'read';

import { FACT_SETTINGS_PSK } from '@tamanu/constants';

import { log } from '../services/logging';

const read = promisify(readSync);

// forget_server_identity() matches this prefix; a new version needs a migration that recreates it.
const SECRET_VERSION = 'S1';

/**
 * Thrown when a secret is not present at the requested path. Distinct from
 * decryption / format errors so callers can fall back through credential
 * sources without swallowing real failures.
 */
export class SecretNotConfiguredError extends Error {
  constructor(message) {
    super(message);
    this.name = 'SecretNotConfiguredError';
  }
}

const ALGORITHM = 'AES-GCM';
const KEY_LENGTH = 256;
const KEY_LENGTH_BYTES = KEY_LENGTH / 8;
const IV_LENGTH = 12;

/** Generates a new raw AES-256 key. */
export async function generateSecretKey() {
  const key = await crypto.subtle.generateKey(
    {
      name: ALGORITHM,
      length: KEY_LENGTH,
    },
    true,
    ['encrypt', 'decrypt'],
  );

  const exported = await crypto.subtle.exportKey('raw', key);
  return Buffer.from(exported);
}

async function importKey(keyBuffer) {
  if (keyBuffer.length !== KEY_LENGTH_BYTES) {
    throw new Error(`Key must be exactly ${KEY_LENGTH_BYTES} bytes (got ${keyBuffer.length})`);
  }
  return crypto.subtle.importKey('raw', keyBuffer, { name: ALGORITHM }, false, [
    'encrypt',
    'decrypt',
  ]);
}

/** Encrypts a plaintext string into a versioned, base64-encoded secret. */
export async function encryptSecret(keyBuffer, plaintext) {
  const key = await importKey(keyBuffer);

  const iv = crypto.getRandomValues(new Uint8Array(IV_LENGTH));
  const plaintextBytes = new TextEncoder().encode(plaintext);

  const ciphertext = await crypto.subtle.encrypt(
    {
      name: ALGORITHM,
      iv,
    },
    key,
    plaintextBytes,
  );

  const ivBase64 = Buffer.from(iv).toString('base64');
  const ciphertextBase64 = Buffer.from(ciphertext).toString('base64');

  return `${SECRET_VERSION}:${ivBase64}:${ciphertextBase64}`;
}

/** Decrypts a versioned, base64-encoded secret back to plaintext. */
export async function decryptSecret(keyBuffer, encrypted) {
  const parts = encrypted.split(':');

  if (parts.length !== 3) {
    throw new Error('Invalid encrypted secret format: expected S1:{iv}:{ciphertext}');
  }

  const [version, ivBase64, ciphertextBase64] = parts;

  if (version !== SECRET_VERSION) {
    throw new Error(`Unsupported secret version: ${version}`);
  }

  const iv = Buffer.from(ivBase64, 'base64');
  if (iv.length !== IV_LENGTH) {
    throw new Error('Decryption failed');
  }

  const ciphertext = Buffer.from(ciphertextBase64, 'base64');
  if (ciphertext.length === 0) {
    throw new Error('Decryption failed');
  }

  const key = await importKey(keyBuffer);

  try {
    const decrypted = await crypto.subtle.decrypt(
      {
        name: ALGORITHM,
        iv,
      },
      key,
      ciphertext,
    );
    return new TextDecoder().decode(decrypted);
  } catch {
    // Wrap WebCrypto's DOMException so we don't leak distinguishing details
    // (wrong key vs. tampered ciphertext vs. AAD mismatch) to callers.
    throw new Error('Decryption failed');
  }
}

export async function readKeyFile(keyFilePath) {
  const keyContent = await fs.readFile(keyFilePath);
  if (keyContent.length !== KEY_LENGTH_BYTES) {
    throw new Error(
      `Key file at ${keyFilePath} must be exactly ${KEY_LENGTH_BYTES} bytes (got ${keyContent.length})`,
    );
  }
  return keyContent;
}

export async function writeKeyFile(keyFilePath, key) {
  await fs.writeFile(keyFilePath, new Uint8Array(key), { mode: 0o600 });
}

/** Reads and decrypts a secret from the config at the given lodash path. */
export async function getConfigSecret(name) {
  const encryptedValue = lodashGet(config, name);
  if (!encryptedValue) {
    throw new SecretNotConfiguredError(`Config value not found at path: ${name}`);
  }
  // Plaintext at this path is treated as "no config secret configured" so
  // callers using a fallback chain (e.g. settings → config secret → plaintext)
  // can fall through cleanly without surfacing a decryption error.
  if (!isEncryptedSecret(encryptedValue)) {
    throw new SecretNotConfiguredError(`Config value at ${name} is not an encrypted secret`);
  }

  return decryptSecret(await readConfigKeyFile(), encryptedValue);
}

// The settings PSK is the pre-shared key that secret settings are encrypted with. There is one
// for the whole deployment, so that every server can decrypt the settings it syncs.
//
// This is the function that reads it from the local secrets store, as a hex string. The database
// sets it with setSettingsPskSource when it starts, because shared/ can't import database models.
let settingsPskSource = null;

/**
 * Point the settings-PSK reader at the local secrets store. Called from
 * initDatabase with the LocalSystemSecret model bound. Clears the cached buffer
 * so a re-registration (e.g. in tests) takes effect.
 */
export function setSettingsPskSource(source) {
  settingsPskSource = source;
  settingsPskKeyBufferPromise = null;
}

// Local secrets store is the source of truth. The legacy crypto.settingsPsk config
// value covers deployments that haven't converged yet, and goes away once the store
// is guaranteed populated.
async function resolveSettingsPsk() {
  // Only fall back to config when the store has no value at all. An empty string is returned as it
  // is, so that it fails the format check in getSettingsPskKeyBuffer.
  const fromStore = settingsPskSource && (await settingsPskSource());
  if (fromStore != null) return fromStore;

  const fromConfig = await getConfigSecret('crypto.settingsPsk');
  // After the read: getConfigSecret throws when unset, so this only fires when config is the source.
  log.warn('settings PSK resolved from legacy crypto.settingsPsk config');
  return fromConfig;
}

// The key buffer is cached until storeSettingsPsk stores a PSK. A failed read
// clears the cache so the next call retries instead of permanently breaking
// secret access.
let settingsPskKeyBufferPromise = null;

const SETTINGS_PSK_HEX_LENGTH = KEY_LENGTH_BYTES * 2;

const SETTINGS_PSK_PATTERN = new RegExp(`^[0-9a-f]{${SETTINGS_PSK_HEX_LENGTH}}$`, 'i');

const isWellFormedSettingsPsk = psk => typeof psk === 'string' && SETTINGS_PSK_PATTERN.test(psk);

export async function getSettingsPskKeyBuffer() {
  if (!settingsPskKeyBufferPromise) {
    settingsPskKeyBufferPromise = (async () => {
      const psk = await resolveSettingsPsk();
      // Check the format before using it. Buffer.from(x, 'hex') stops at the first invalid
      // character without throwing, so a bad PSK would give a short key and decryption would fail
      // later with nothing pointing at the PSK.
      if (!isWellFormedSettingsPsk(psk)) {
        throw new Error(
          `Settings PSK must be exactly ${SETTINGS_PSK_HEX_LENGTH} hex characters ` +
            `(${KEY_LENGTH_BYTES} bytes for AES-${KEY_LENGTH}); the local secrets store ` +
            `may be unprovisioned or corrupt`,
        );
      }
      return Buffer.from(psk, 'hex');
    })().catch(err => {
      settingsPskKeyBufferPromise = null;
      throw err;
    });
  }
  return settingsPskKeyBufferPromise;
}

// Adopts the legacy crypto.settingsPsk config value if one is present, otherwise
// generates a fresh key. Both branches yield a hex PSK string.
async function resolveOrGeneratePsk() {
  try {
    return await getConfigSecret('crypto.settingsPsk');
  } catch (err) {
    if (!(err instanceof SecretNotConfiguredError)) throw err;
    return (await generateSecretKey()).toString('hex');
  }
}

/**
 * Makes sure there is a settings PSK in the local secrets store, creating one if needed. Only
 * central may call this. A facility has to get its PSK from central, because a key it made itself
 * couldn't decrypt the secrets central puts in synced settings.
 */
export async function ensureSettingsPsk(localSystemSecret) {
  if (await localSystemSecret.get(FACT_SETTINGS_PSK)) return;
  // Only the legacy config value can be refused here, and generating a fresh key instead would
  // leave secrets encrypted under the configured one unreadable.
  if (!(await storeSettingsPsk(localSystemSecret, await resolveOrGeneratePsk()))) {
    throw new Error(
      `crypto.settingsPsk in config must decrypt to exactly ${SETTINGS_PSK_HEX_LENGTH} hex characters`,
    );
  }
}

/**
 * Stores the settings PSK unless one is already stored, and forgets the cached key so the next
 * read looks it up again. The server may be running and have cached a key from the config fallback.
 * A malformed PSK is refused, as once stored it would stay and break every secret read.
 * Returns whether the PSK was accepted.
 */
export async function storeSettingsPsk(localSystemSecret, psk) {
  if (!isWellFormedSettingsPsk(psk)) {
    log.error('storeSettingsPsk: refused a malformed settings PSK', {
      expectedHexLength: SETTINGS_PSK_HEX_LENGTH,
      receivedLength: psk?.length,
    });
    return false;
  }
  await localSystemSecret.setIfAbsent(FACT_SETTINGS_PSK, psk);
  settingsPskKeyBufferPromise = null;
  return true;
}

/** Reads and decrypts a secret stored in the settings table. */
export async function getSettingSecret(settings, name) {
  const encryptedValue = await settings.get(name);
  if (!encryptedValue || typeof encryptedValue !== 'string') {
    throw new SecretNotConfiguredError(`Secret setting not found: ${name}`);
  }
  if (!isEncryptedSecret(encryptedValue)) {
    throw new Error(
      `Setting at ${name} is not encrypted; re-save it via the admin UI to encrypt it`,
    );
  }

  const keyBuffer = await getSettingsPskKeyBuffer();
  return decryptSecret(keyBuffer, encryptedValue);
}

/**
 * Read a secret setting, returning undefined when it isn't set anywhere. While a
 * deployment transitions off config files, an unset setting falls back to its legacy
 * config source per CONFIG_TO_SECRET_SETTINGS (plaintext or config-encrypted); the
 * fallback goes away with the config file. Decryption and other unexpected errors
 * are rethrown, never swallowed into the fallback.
 */
export async function getOptionalSettingSecret(settings, name) {
  try {
    return await getSettingSecret(settings, name);
  } catch (error) {
    if (!(error instanceof SecretNotConfiguredError)) throw error;
  }
  const entry = CONFIG_TO_SECRET_SETTINGS.find(secret => secret.setting === name);
  if (!entry) return undefined;
  if (entry.encryptedInConfig) {
    try {
      return await getConfigSecret(entry.config);
    } catch (error) {
      if (!(error instanceof SecretNotConfiguredError)) throw error;
      // absent or plaintext at the config path — fall through to the raw read
    }
  }
  const raw = lodashGet(config, entry.config);
  return typeof raw === 'string' && raw.trim() ? raw : undefined;
}

/** Returns true if `value` looks like an encrypted secret produced by encryptSecret. */
export function isEncryptedSecret(value) {
  if (typeof value !== 'string') return false;
  const parts = value.split(':');
  return parts.length === 3 && parts[0] === SECRET_VERSION;
}

// The default crypto.keyFile. It sits beside the server's own config (the last NODE_CONFIG_DIR,
// which defaults to config/ in the working directory) rather than resolving against the working
// directory, so a script run from elsewhere with NODE_CONFIG_DIR reads the server's key.
const DEFAULT_KEY_FILE = 'config/dev-secret.key';

const isDefaultKeyFile = () => config.get('crypto.keyFile') === DEFAULT_KEY_FILE;

/** Single source of truth for resolving the configured key file path. */
export function getConfigKeyFilePath() {
  const keyFilePath = config.get('crypto.keyFile');

  if (!keyFilePath) {
    throw new Error('crypto.keyFile is not configured');
  }
  if (!isDefaultKeyFile()) return keyFilePath;

  const configDirectories = config.util.getEnv('NODE_CONFIG_DIR').split(path.delimiter);
  return path.resolve(configDirectories.at(-1), path.basename(DEFAULT_KEY_FILE));
}

// The development key that was once committed to the repository. It is public, so only development
// environments accept it, and the upgrade re-encrypts whatever is still stored under it.
export const PUBLISHED_DEVELOPMENT_KEY = Buffer.from(
  '925a3b8ca2c44b9aa07e4ff3fc8d82be2f13b71a316aacb7d50d4bf98a52ea78',
  'hex',
);

// Development environments name themselves. Anything else, an unset NODE_ENV included, is treated
// as a deployment, since a shell on one carries no NODE_ENV.
const DEVELOPMENT_ENVIRONMENTS = ['development', 'test', 'e2e'];
const isDevelopmentEnvironment = () => DEVELOPMENT_ENVIRONMENTS.includes(process.env.NODE_ENV);

/** How an operator gives a deployment a key of its own, for errors about a missing or refused key. */
export const PROVIDE_KEY_ADVICE =
  'Set CRYPTO_KEY_FILE to the path of a key file for this server, mounted where it runs. To generate one, run `configSecret init` with CRYPTO_KEY_FILE already set: it writes to that path.';

// Written aside and linked into place, so concurrent readers (parallel test workers) never see a
// partly written key, and the first writer wins.
async function createDevelopmentKeyFile(keyFilePath) {
  try {
    await fs.access(keyFilePath);
    return;
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }

  const pendingPath = `${keyFilePath}.${crypto.randomUUID()}`;
  await writeKeyFile(pendingPath, await generateSecretKey());
  try {
    await fs.link(pendingPath, keyFilePath);
    log.info(`Generated a development key file at ${keyFilePath}`);
  } catch (err) {
    if (err.code !== 'EEXIST') throw err;
  } finally {
    await fs.unlink(pendingPath);
  }
}

/** Reads the configured key file, refusing the published development key outside development. */
export async function readConfigKeyFile() {
  const keyFilePath = getConfigKeyFilePath();
  // In a development environment a missing default key file is generated, so every checkout has
  // a key of its own.
  if (isDevelopmentEnvironment() && isDefaultKeyFile()) {
    await createDevelopmentKeyFile(keyFilePath);
  }

  const keyBuffer = await readKeyFile(keyFilePath).catch(err => {
    if (err.code !== 'ENOENT' || isDevelopmentEnvironment()) throw err;
    // Keeps the code, so callers with more context (the upgrade) can still tell it apart.
    throw Object.assign(
      new Error(
        [
          `There is no key file at ${keyFilePath} (config crypto.keyFile).`,
          PROVIDE_KEY_ADVICE,
        ].join('\n'),
        { cause: err },
      ),
      { code: err.code },
    );
  });
  if (!isDevelopmentEnvironment() && keyBuffer.equals(PUBLISHED_DEVELOPMENT_KEY)) {
    throw new Error(
      [
        `The key file at ${keyFilePath} (config crypto.keyFile) is the development key published in the Tamanu repository, which only development environments use (NODE_ENV is ${process.env.NODE_ENV ?? 'unset'}).`,
        PROVIDE_KEY_ADVICE,
        "Once the server has a key of its own, the next upgrade re-encrypts its stored secrets from the development key under that key.",
      ].join('\n'),
    );
  }
  return keyBuffer;
}

/** CLI helper: create a new key file. Throws if one already exists. */
export async function initConfigSecretKeyFile() {
  const keyFilePath = getConfigKeyFilePath();

  try {
    await fs.access(keyFilePath);
    throw new Error(
      `Key file already exists at ${keyFilePath}. Remove it first if you want to regenerate.`,
    );
  } catch (err) {
    if (err.code !== 'ENOENT') {
      throw err;
    }
  }

  const key = await generateSecretKey();
  await writeKeyFile(keyFilePath, key);

  return keyFilePath;
}

/** CLI helper: encrypt a value with the configured key file. */
export async function encryptConfigValue(plaintext) {
  return encryptSecret(await readConfigKeyFile(), plaintext);
}

/** CLI action: create a key file and optionally encrypt a settings PSK. */
export async function configSecretInitAction(stdout, stderr) {
  const keyFilePath = await initConfigSecretKeyFile();
  stderr.write(`Successfully created key file at: ${keyFilePath}\n`);
  stderr.write('Keep this file secure and back it up safely.\n');
  stderr.write('You will need it to decrypt any secrets encrypted with it.\n\n');

  const settingsPsk = await read({
    prompt: `Enter settings PSK as hex (${SETTINGS_PSK_HEX_LENGTH} hex chars, leave empty to skip): `,
    silent: true,
    replace: '*',
  });

  let settingsPskLine = '';
  if (settingsPsk) {
    if (!/^[0-9a-fA-F]+$/.test(settingsPsk)) {
      throw new Error('Settings PSK must be a hexadecimal string');
    }

    if (settingsPsk.length !== SETTINGS_PSK_HEX_LENGTH) {
      throw new Error(
        `Settings PSK must be exactly ${SETTINGS_PSK_HEX_LENGTH} hex characters (${KEY_LENGTH_BYTES} bytes for AES-${KEY_LENGTH}), got ${settingsPsk.length}`,
      );
    }

    const keyBuffer = await readKeyFile(keyFilePath);
    const encryptedPsk = await encryptSecret(keyBuffer, settingsPsk);
    settingsPskLine = `\n  settingsPsk: ${JSON.stringify(encryptedPsk)},`;
  }

  stderr.write('\nAdd this to your config file:\n\n');
  stdout.write(`crypto: {\n  keyFile: ${JSON.stringify(keyFilePath)},${settingsPskLine}\n},\n`);
}

/** CLI action: encrypt a single value with the configured key file. */
export async function configSecretEncryptAction(stdout, stderr) {
  const value = await read({
    prompt: 'Enter value to encrypt: ',
    silent: true,
    replace: '*',
  });

  if (!value) {
    throw new Error('No value provided');
  }

  const encrypted = await encryptConfigValue(value);
  stderr.write('Encrypted value (copy this to your config):\n');
  stdout.write(`${encrypted}\n`);
}
