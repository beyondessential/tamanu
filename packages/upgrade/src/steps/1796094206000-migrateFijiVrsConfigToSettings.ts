import { FACT_FIJI_VRS_CONFIG_MIGRATED, SETTINGS_SCOPES } from '@tamanu/constants';
import { configOverridesForScope } from '@tamanu/settings';
import { get as getAtPath } from 'es-toolkit/compat';

import type { Steps, StepArgs } from '../step.ts';
import { END } from '../step.js';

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
      const overrides = configOverridesForScope(SETTINGS_SCOPES.CENTRAL);
      for (const key of KEYS) {
        const value = getAtPath(overrides, key);
        if (value == null || value === '') continue;
        if ((await Setting.get(key, null, SETTINGS_SCOPES.CENTRAL)) !== undefined) continue;
        await Setting.set(key, value, SETTINGS_SCOPES.CENTRAL);
      }
      await LocalSystemFact.set(FACT_FIJI_VRS_CONFIG_MIGRATED, toVersion);
    },
  },
];
