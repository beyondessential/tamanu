import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  FACT_CENTRAL_CONFIG_MIGRATED,
  FACT_CENTRAL_LATE_CONFIG_MIGRATED,
  FACT_CENTRAL_SYNC_CONFIG_MIGRATED,
} from '@tamanu/constants';

vi.mock('@tamanu/settings', () => ({ configOverridesForScope: vi.fn() }));

import { configOverridesForScope } from '@tamanu/settings';
import { STEPS } from '../../src/steps/1796094551077-migrateCentralSyncConfigToSettings.js';

const step = STEPS[0];

const makeArgs = (facts: Record<string, string> = {}) => ({
  models: {
    Setting: { get: vi.fn().mockResolvedValue(undefined), set: vi.fn() },
    LocalSystemFact: { get: vi.fn(async (key: string) => facts[key]), set: vi.fn() },
  },
  serverType: 'central',
  toVersion: '2.99.0',
});

describe('1796094551077-migrateCentralSyncConfigToSettings', () => {
  beforeEach(() => vi.clearAllMocks());

  it('runs on a central server that already ran the earlier config migrations', async () => {
    const args = makeArgs({
      [FACT_CENTRAL_CONFIG_MIGRATED]: '2.66.0',
      [FACT_CENTRAL_LATE_CONFIG_MIGRATED]: '2.70.0',
    });
    expect(await step.check(args)).toBe(true);
    expect(await step.check({ ...makeArgs(), serverType: 'facility' })).toBe(false);
    expect(await step.check(makeArgs({ [FACT_CENTRAL_SYNC_CONFIG_MIGRATED]: '2.71.0' }))).toBe(
      false,
    );
  });

  it('copies config values into the central settings', async () => {
    configOverridesForScope.mockReturnValue({
      sync: { maxConcurrentSessions: 8, lookupTable: { enabled: false } },
    });
    const args = makeArgs();
    await step.run(args);
    expect(args.models.Setting.set).toHaveBeenCalledWith(
      'sync.maxConcurrentSessions',
      8,
      'central',
    );
    expect(args.models.Setting.set).toHaveBeenCalledWith(
      'sync.lookupTable.enabled',
      false,
      'central',
    );
    expect(args.models.Setting.set).toHaveBeenCalledTimes(2);
    expect(args.models.LocalSystemFact.set).toHaveBeenCalledWith(
      FACT_CENTRAL_SYNC_CONFIG_MIGRATED,
      '2.99.0',
    );
  });

  it('leaves a recorded setting alone', async () => {
    configOverridesForScope.mockReturnValue({ sync: { maxConcurrentSessions: 8 } });
    const args = makeArgs();
    args.models.Setting.get.mockResolvedValue(2);
    await step.run(args);
    expect(args.models.Setting.set).not.toHaveBeenCalled();
    expect(args.models.LocalSystemFact.set).toHaveBeenCalled();
  });
});
