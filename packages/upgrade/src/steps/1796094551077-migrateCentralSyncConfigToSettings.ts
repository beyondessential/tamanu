import { FACT_CENTRAL_SYNC_CONFIG_MIGRATED } from '@tamanu/constants';

import type { Steps, StepArgs } from '../step.ts';
import { END } from '../step.js';
import { copyCentralConfigKeys } from './1792360406000-migrateLateCentralConfigToSettings.js';

export const CENTRAL_SYNC_KEYS = [
  'sync.maxConcurrentSessions',
  'sync.maxRecordsPerSnapshotChunk',
  'sync.syncSessionTimeoutMs',
  'sync.snapshotTransactionTimeoutMs',
  'sync.awaitPreparation',
  'sync.lookupTable.enabled',
  'sync.lookupTable.avoidRepull',
  'sync.lookupTable.perModelUpdateTimeoutMs',
];

export const STEPS: Steps = [
  {
    at: END,
    async check({ serverType, models: { LocalSystemFact } }: StepArgs) {
      return (
        serverType === 'central' && !(await LocalSystemFact.get(FACT_CENTRAL_SYNC_CONFIG_MIGRATED))
      );
    },
    async run({ toVersion, models: { Setting, LocalSystemFact } }: StepArgs) {
      await copyCentralConfigKeys(Setting, CENTRAL_SYNC_KEYS);
      await LocalSystemFact.set(FACT_CENTRAL_SYNC_CONFIG_MIGRATED, toVersion);
    },
  },
];
