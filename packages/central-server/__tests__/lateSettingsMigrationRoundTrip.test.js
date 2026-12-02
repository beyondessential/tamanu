import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import config from 'config';
import { cloneDeep } from 'es-toolkit/compat';
import {
  FACT_CENTRAL_CONFIG_SECRETS_RETRIED,
  FACT_CENTRAL_SYNC_CONFIG_MIGRATED,
  FACT_FIJI_VRS_CONFIG_MIGRATED,
  SETTINGS_SCOPES,
} from '@tamanu/constants';
import {
  decryptSecret,
  getConfigSecret,
  SecretNotConfiguredError,
} from '@tamanu/shared/utils/crypto';

import { STEPS as FIJI_VRS_STEPS } from '../../upgrade/src/steps/1796094206000-migrateFijiVrsConfigToSettings';
import { STEPS as CENTRAL_SYNC_STEPS } from '../../upgrade/src/steps/1796094551077-migrateCentralSyncConfigToSettings';
import { STEPS as SECRETS_RETRY_STEPS } from '../../upgrade/src/steps/1796251148476-retryCentralConfigSecretsToSettings';
import { createTestContext } from './utilities';

const TEST_KEY_BUFFER = Buffer.alloc(32, 0xab);
vi.mock('@tamanu/shared/utils/crypto', async () => {
  const original = await vi.importActual('@tamanu/shared/utils/crypto');
  return {
    ...original,
    getSettingsPskKeyBuffer: vi.fn(async () => Buffer.alloc(32, 0xab)),
    getConfigSecret: vi.fn(),
  };
});

const logStub = { info() {}, warn() {}, error() {}, debug() {} };

describe('2.71 config->settings steps against a real database', () => {
  const CENTRAL = SETTINGS_SCOPES.CENTRAL;
  const originalFijiVrs = cloneDeep(config.integrations.fijiVrs);
  const originalSync = cloneDeep(config.sync);
  const originalMailgun = cloneDeep(config.mailgun);
  let ctx;
  let models;

  const runStep = ([step]) =>
    step.run({ toVersion: '2.71.0', log: logStub, models, serverType: 'central' });

  beforeAll(async () => {
    ctx = await createTestContext();
    ({ models } = ctx.store);
  });
  afterAll(async () => ctx.close());
  beforeEach(async () => {
    await models.Setting.destroy({ where: {}, force: true });
    getConfigSecret.mockReset();
    getConfigSecret.mockImplementation(async name =>
      Promise.reject(new SecretNotConfiguredError(name)),
    );
  });
  afterEach(() => {
    config.integrations.fijiVrs = cloneDeep(originalFijiVrs);
    config.sync = cloneDeep(originalSync);
    config.mailgun = cloneDeep(originalMailgun);
  });

  it('moves the Fiji VRS connection details into settings, the password encrypted', async () => {
    config.integrations.fijiVrs = {
      ...originalFijiVrs,
      host: 'http://vrs.test:1234',
      username: 'vrs-user',
      password: 'vrs-password',
    };
    getConfigSecret.mockImplementation(async name =>
      name === 'integrations.fijiVrs.password'
        ? 'vrs-password'
        : Promise.reject(new SecretNotConfiguredError(name)),
    );

    await runStep(FIJI_VRS_STEPS);

    expect(await models.Setting.get('integrations.fijiVrs.host', null, CENTRAL)).toBe(
      'http://vrs.test:1234',
    );
    expect(await models.Setting.get('integrations.fijiVrs.username', null, CENTRAL)).toBe(
      'vrs-user',
    );
    const stored = await models.Setting.get('integrations.fijiVrs.password', null, CENTRAL);
    expect(stored).not.toBe('vrs-password');
    expect(await decryptSecret(TEST_KEY_BUFFER, stored)).toBe('vrs-password');
    expect(await models.LocalSystemFact.get(FACT_FIJI_VRS_CONFIG_MIGRATED)).toBe('2.71.0');
  });

  it('moves central sync tuning into settings', async () => {
    config.sync = { ...originalSync, maxConcurrentSessions: 7 };

    await runStep(CENTRAL_SYNC_STEPS);

    expect(await models.Setting.get('sync.maxConcurrentSessions', null, CENTRAL)).toBe(7);
    expect(await models.LocalSystemFact.get(FACT_CENTRAL_SYNC_CONFIG_MIGRATED)).toBe('2.71.0');
  });

  it('moves a config secret the earlier copy missed into an encrypted setting', async () => {
    config.mailgun = { ...originalMailgun, apiKey: 'mailgun-key' };

    await runStep(SECRETS_RETRY_STEPS);

    const stored = await models.Setting.get('mail.mailgun.apiKey', null, CENTRAL);
    expect(stored).not.toBe('mailgun-key');
    expect(await decryptSecret(TEST_KEY_BUFFER, stored)).toBe('mailgun-key');
    expect(await models.LocalSystemFact.get(FACT_CENTRAL_CONFIG_SECRETS_RETRIED)).toBe('2.71.0');
  });

  it('leaves a secret already set in settings alone', async () => {
    config.mailgun = { ...originalMailgun, apiKey: 'mailgun-key' };
    await models.Setting.setSecret('mail.mailgun.apiKey', 'operator-key', CENTRAL);

    await runStep(SECRETS_RETRY_STEPS);

    const stored = await models.Setting.get('mail.mailgun.apiKey', null, CENTRAL);
    expect(await decryptSecret(TEST_KEY_BUFFER, stored)).toBe('operator-key');
  });
});
