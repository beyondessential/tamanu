import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  FACT_CENTRAL_CONFIG_MIGRATED,
  FACT_CENTRAL_LATE_CONFIG_MIGRATED,
  FACT_CENTRAL_REMAINING_CONFIG_MIGRATED,
} from '@tamanu/constants';

vi.mock('@tamanu/settings', () => ({ configOverridesForScope: vi.fn() }));
vi.mock('../../src/steps/1785000000000-migrateCentralConfigToSettings.js', () => ({
  migrateSecrets: vi.fn(),
}));

import { configOverridesForScope } from '@tamanu/settings';
import { migrateSecrets } from '../../src/steps/1785000000000-migrateCentralConfigToSettings.js';
import { STEPS } from '../../src/steps/1796251148476-migrateRemainingCentralConfigToSettings.js';

const step = STEPS[0];

const makeArgs = (facts: Record<string, string> = {}) => ({
  models: {
    Setting: { get: vi.fn().mockResolvedValue(undefined), set: vi.fn() },
    LocalSystemFact: { get: vi.fn(async (key: string) => facts[key]), set: vi.fn() },
  },
  serverType: 'central',
  toVersion: '2.99.0',
  log: { warn: vi.fn() },
});

describe('1796251148476-migrateRemainingCentralConfigToSettings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (configOverridesForScope as any).mockReturnValue({});
  });

  it('runs once, on a central server that already ran the earlier config migrations', async () => {
    const args = makeArgs({
      [FACT_CENTRAL_CONFIG_MIGRATED]: '2.66.0',
      [FACT_CENTRAL_LATE_CONFIG_MIGRATED]: '2.70.0',
    });
    expect(await step.check(args)).toBe(true);
    expect(await step.check({ ...makeArgs(), serverType: 'facility' })).toBe(false);
    expect(await step.check(makeArgs({ [FACT_CENTRAL_REMAINING_CONFIG_MIGRATED]: '2.71.0' }))).toBe(
      false,
    );
  });

  it('runs after the settings PSK is provisioned', () => {
    expect(step.after).toEqual(['upgrade/1785100000000-provisionCentralSettingsPsk/0']);
  });

  it('copies sync tuning and the Fiji VRS host and username from config', async () => {
    (configOverridesForScope as any).mockReturnValue({
      sync: { maxConcurrentSessions: 8, lookupTable: { enabled: false } },
      integrations: { fijiVrs: { host: 'http://vrs.test:1234/', username: 'vrs-user' } },
    });
    const args = makeArgs();
    await step.run(args);
    expect(args.models.Setting.set.mock.calls).toEqual([
      ['sync.maxConcurrentSessions', 8, 'central'],
      ['sync.lookupTable.enabled', false, 'central'],
      ['integrations.fijiVrs.host', 'http://vrs.test:1234/', 'central'],
      ['integrations.fijiVrs.username', 'vrs-user', 'central'],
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

  it('leaves a recorded setting alone', async () => {
    (configOverridesForScope as any).mockReturnValue({ sync: { maxConcurrentSessions: 8 } });
    const args = makeArgs();
    args.models.Setting.get.mockResolvedValue(2);
    await step.run(args);
    expect(args.models.Setting.set).not.toHaveBeenCalled();
  });

  it('copies the central config secrets and records the fact', async () => {
    const args = makeArgs();
    await step.run(args);
    expect(migrateSecrets).toHaveBeenCalledWith(args.models.Setting, 'central', args.log);
    expect(args.models.LocalSystemFact.set).toHaveBeenCalledWith(
      FACT_CENTRAL_REMAINING_CONFIG_MIGRATED,
      '2.99.0',
    );
  });
});
