import { FACT_FIJI_VRS_CONFIG_MIGRATED, SETTINGS_SCOPES } from '@tamanu/constants';
import { CONFIG_TO_SECRET_SETTINGS, configOverridesForScope } from '@tamanu/settings';
import { get as getAtPath } from 'es-toolkit/compat';

import type { Steps, StepArgs } from '../step.ts';
import { END, needsStep } from '../step.js';
import { migrateSecret } from './1785000000000-migrateCentralConfigToSettings.js';

const KEYS = ['integrations.fijiVrs.host', 'integrations.fijiVrs.username'];
const PASSWORD_KEY = 'integrations.fijiVrs.password';

export const STEPS: Steps = [
  {
    at: END,
    after: [needsStep('1785100000000-provisionCentralSettingsPsk/0')],
    async check({ serverType, models: { LocalSystemFact } }: StepArgs) {
      return (
        serverType === 'central' && !(await LocalSystemFact.get(FACT_FIJI_VRS_CONFIG_MIGRATED))
      );
    },
    async run({ toVersion, log, models: { Setting, LocalSystemFact } }: StepArgs) {
      const overrides = configOverridesForScope(SETTINGS_SCOPES.CENTRAL);
      for (const key of KEYS) {
        const value = getAtPath(overrides, key);
        if (value == null || value === '') continue;
        if ((await Setting.get(key, null, SETTINGS_SCOPES.CENTRAL)) !== undefined) continue;
        await Setting.set(key, value, SETTINGS_SCOPES.CENTRAL);
      }
      const password = CONFIG_TO_SECRET_SETTINGS.find(entry => entry.setting === PASSWORD_KEY);
      if (password) await migrateSecret(Setting, password, log);
      await LocalSystemFact.set(FACT_FIJI_VRS_CONFIG_MIGRATED, toVersion);
    },
  },
];
