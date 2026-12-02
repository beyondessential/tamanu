import { FACT_CENTRAL_CONFIG_SECRETS_RETRIED, SETTINGS_SCOPES } from '@tamanu/constants';

import type { Steps, StepArgs } from '../step.ts';
import { END, needsStep } from '../step.js';
import { migrateSecrets } from './1785000000000-migrateCentralConfigToSettings.js';

export const STEPS: Steps = [
  {
    at: END,
    after: [needsStep('1785100000000-provisionCentralSettingsPsk/0')],
    async check({ serverType, models: { LocalSystemFact } }: StepArgs) {
      return (
        serverType === 'central' &&
        !(await LocalSystemFact.get(FACT_CENTRAL_CONFIG_SECRETS_RETRIED))
      );
    },
    async run({ toVersion, log, models: { Setting, LocalSystemFact } }: StepArgs) {
      await migrateSecrets(Setting, SETTINGS_SCOPES.CENTRAL, log);
      await LocalSystemFact.set(FACT_CENTRAL_CONFIG_SECRETS_RETRIED, toVersion);
    },
  },
];
