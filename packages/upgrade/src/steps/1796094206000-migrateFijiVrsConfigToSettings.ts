import { FACT_FIJI_VRS_CONFIG_MIGRATED } from '@tamanu/constants';

import type { Steps, StepArgs } from '../step.ts';
import { END } from '../step.js';
import { copyCentralConfigKeys } from './1792360406000-migrateLateCentralConfigToSettings.js';

// The password is a config secret, copied by the config secrets retry step.
const KEYS = ['integrations.fijiVrs.host', 'integrations.fijiVrs.username'];

export const STEPS: Steps = [
  {
    at: END,
    async check({ serverType, models: { LocalSystemFact } }: StepArgs) {
      return (
        serverType === 'central' && !(await LocalSystemFact.get(FACT_FIJI_VRS_CONFIG_MIGRATED))
      );
    },
    async run({ toVersion, models: { Setting, LocalSystemFact } }: StepArgs) {
      await copyCentralConfigKeys(Setting, KEYS);
      await LocalSystemFact.set(FACT_FIJI_VRS_CONFIG_MIGRATED, toVersion);
    },
  },
];
