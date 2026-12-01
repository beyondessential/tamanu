import { describe, it, expect, vi, beforeEach } from 'vitest';
import { FACT_FIJI_VRS_CONFIG_MIGRATED } from '@tamanu/constants';

vi.mock('config', () => ({ __esModule: true, default: {} }));

vi.mock('@tamanu/settings', () => ({
  configOverridesForScope: vi.fn(),
  CONFIG_TO_SECRET_SETTINGS: [
    { config: 'mailgun.apiKey', setting: 'mail.mailgun.apiKey', scope: 'central' },
    {
      config: 'integrations.fijiVrs.password',
      setting: 'integrations.fijiVrs.password',
      scope: 'central',
    },
  ],
}));

vi.mock('@tamanu/shared/utils/crypto', () => ({
  encryptSecret: vi.fn(),
  getSettingsPskKeyBuffer: vi.fn(),
  getConfigSecret: vi.fn(),
  SecretNotConfiguredError: class SecretNotConfiguredError extends Error {},
}));

import config from 'config';
import { configOverridesForScope } from '@tamanu/settings';
import { STEPS } from '../../src/steps/1796094206000-migrateFijiVrsConfigToSettings.js';

const step = STEPS[0];

const makeArgs = () => ({
  models: {
    Setting: { get: vi.fn().mockResolvedValue(undefined), set: vi.fn(), setSecret: vi.fn() },
    LocalSystemFact: { get: vi.fn().mockResolvedValue(undefined), set: vi.fn() },
  },
  serverType: 'central',
  toVersion: '2.99.0',
});

describe('1796094206000-migrateFijiVrsConfigToSettings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (config as any).mailgun = { apiKey: 'mailgun-key' };
    (config as any).integrations = { fijiVrs: { password: 'vrs-password' } };
    (configOverridesForScope as any).mockReturnValue({
      integrations: { fijiVrs: { host: 'http://vrs.test:1234', username: 'vrs-user' } },
    });
  });

  it('runs only on a central server that has not copied the connection details', async () => {
    expect(await step.check(makeArgs())).toBe(true);
    expect(await step.check({ ...makeArgs(), serverType: 'facility' })).toBe(false);
    const migrated = makeArgs();
    migrated.models.LocalSystemFact.get.mockResolvedValue('2.71.0');
    expect(await step.check(migrated)).toBe(false);
  });

  it('runs after the settings PSK is provisioned', () => {
    expect(step.after).toEqual(['upgrade/1785100000000-provisionCentralSettingsPsk/0']);
  });

  it('copies the host, username and password from config', async () => {
    const args = makeArgs();
    await step.run(args);
    expect(args.models.Setting.set.mock.calls).toEqual([
      ['integrations.fijiVrs.host', 'http://vrs.test:1234', 'central'],
      ['integrations.fijiVrs.username', 'vrs-user', 'central'],
    ]);
    expect(args.models.Setting.setSecret.mock.calls).toEqual([
      ['integrations.fijiVrs.password', 'vrs-password', 'central'],
    ]);
    expect(args.models.LocalSystemFact.set).toHaveBeenCalledWith(
      FACT_FIJI_VRS_CONFIG_MIGRATED,
      '2.99.0',
    );
  });

  it('copies a host with a trailing slash unchanged', async () => {
    (configOverridesForScope as any).mockReturnValue({
      integrations: { fijiVrs: { host: 'http://vrs.test:1234/' } },
    });
    const args = makeArgs();
    await step.run(args);
    expect(args.models.Setting.set.mock.calls).toEqual([
      ['integrations.fijiVrs.host', 'http://vrs.test:1234/', 'central'],
    ]);
  });

  it.each([null, ''])('skips a %j value', async value => {
    (configOverridesForScope as any).mockReturnValue({
      integrations: { fijiVrs: { host: value, username: value } },
    });
    const args = makeArgs();
    await step.run(args);
    expect(args.models.Setting.set).not.toHaveBeenCalled();
  });

  it('leaves recorded settings alone', async () => {
    const args = makeArgs();
    args.models.Setting.get.mockResolvedValue('recorded');
    await step.run(args);
    expect(args.models.Setting.set).not.toHaveBeenCalled();
    expect(args.models.Setting.setSecret).not.toHaveBeenCalled();
    expect(args.models.LocalSystemFact.set).toHaveBeenCalled();
  });

  it('writes nothing when config holds no connection details', async () => {
    (config as any).integrations = { fijiVrs: { password: null } };
    (configOverridesForScope as any).mockReturnValue({});
    const args = makeArgs();
    await step.run(args);
    expect(args.models.Setting.set).not.toHaveBeenCalled();
    expect(args.models.Setting.setSecret).not.toHaveBeenCalled();
    expect(args.models.LocalSystemFact.set).toHaveBeenCalled();
  });
});
