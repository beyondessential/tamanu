import { FACT_CENTRAL_REMAINING_CONFIG_MIGRATED, SETTINGS_SCOPES } from '@tamanu/constants';

import type { Steps, StepArgs } from '../step.ts';
import { END, needsStep } from '../step.js';
import { migrateSecrets } from './1785000000000-migrateCentralConfigToSettings.js';
import { copyCentralConfigKeys } from './1792360406000-migrateLateCentralConfigToSettings.js';

export const CENTRAL_SYNC_KEYS = [
  'sync.maxConcurrentSessions',
  'sync.maxRecordsPerSnapshotChunk',
  'sync.syncSessionTimeoutMs',
  'sync.snapshotTransactionTimeoutMs',
  'sync.lookupTable.enabled',
  'sync.lookupTable.avoidRepull',
  'sync.lookupTable.perModelUpdateTimeoutMs',
];

const FIJI_VRS_KEYS = ['integrations.fijiVrs.host', 'integrations.fijiVrs.username'];

export const STEPS: Steps = [
  {
    at: END,
    after: [needsStep('1785100000000-provisionCentralSettingsPsk/0')],
    async check({ serverType, models: { LocalSystemFact } }: StepArgs) {
      return (
        serverType === 'central' &&
        !(await LocalSystemFact.get(FACT_CENTRAL_REMAINING_CONFIG_MIGRATED))
      );
    },
    async run({ toVersion, log, models: { Setting, LocalSystemFact } }: StepArgs) {
      await copyCentralConfigKeys(Setting, [...CENTRAL_SYNC_KEYS, ...FIJI_VRS_KEYS]);
      await migrateSecrets(Setting, SETTINGS_SCOPES.CENTRAL, log);
      await LocalSystemFact.set(FACT_CENTRAL_REMAINING_CONFIG_MIGRATED, toVersion);
    },
  },
];
