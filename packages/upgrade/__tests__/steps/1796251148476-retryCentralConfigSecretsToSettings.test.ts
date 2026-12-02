import { describe, it, expect, vi, beforeEach } from 'vitest';
import { FACT_CENTRAL_CONFIG_SECRETS_RETRIED } from '@tamanu/constants';

vi.mock('../../src/steps/1785000000000-migrateCentralConfigToSettings.js', () => ({
  migrateSecrets: vi.fn(),
}));

import { migrateSecrets } from '../../src/steps/1785000000000-migrateCentralConfigToSettings.js';
import { STEPS } from '../../src/steps/1796251148476-retryCentralConfigSecretsToSettings.js';

const step = STEPS[0];

const makeArgs = () => ({
  models: {
    Setting: {},
    LocalSystemFact: { get: vi.fn().mockResolvedValue(undefined), set: vi.fn() },
  },
  serverType: 'central',
  toVersion: '2.99.0',
  log: { warn: vi.fn() },
});

describe('1796251148476-retryCentralConfigSecretsToSettings', () => {
  beforeEach(() => vi.clearAllMocks());

  it('runs on a central server that has not retried the copy', async () => {
    expect(await step.check(makeArgs())).toBe(true);
    expect(await step.check({ ...makeArgs(), serverType: 'facility' })).toBe(false);
    const retried = makeArgs();
    retried.models.LocalSystemFact.get.mockResolvedValue('2.71.0');
    expect(await step.check(retried)).toBe(false);
  });

  it('runs after the settings PSK is provisioned', () => {
    expect(step.after).toEqual(['upgrade/1785100000000-provisionCentralSettingsPsk/0']);
  });

  it('copies the central config secrets and records the fact', async () => {
    const args = makeArgs();
    await step.run(args);
    expect(migrateSecrets).toHaveBeenCalledWith(args.models.Setting, 'central', args.log);
    expect(args.models.LocalSystemFact.set).toHaveBeenCalledWith(
      FACT_CENTRAL_CONFIG_SECRETS_RETRIED,
      '2.99.0',
    );
  });
});
