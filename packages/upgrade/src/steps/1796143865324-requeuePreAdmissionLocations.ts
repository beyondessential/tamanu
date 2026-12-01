import { QueryTypes } from 'sequelize';
import { END, type Steps, type StepArgs } from '../step.js';

// The migration that gives each facility its pre-admission placeholder location
// (1796014994991-provisionPreAdmissionLocations) runs with the sync tick trigger disabled, so its
// rows keep the column default tick of 0, which only a facility's first full sync pulls. A facility
// that had synced before would never receive its own, and could not create a pre-admission.
//
// Re-marking them here, after the migrations have re-enabled the trigger, has it stamp the current
// tick in place of 1, as in bumpSyncTickForRepull, so every facility pulls its own on its next sync.
// No after: gate, so a deployment that had already run the migration is caught too; matching on the
// tick leaves nothing to do once they have been stamped.
// spec: specs/encounters/pre-admission.md
const UNSTAMPED_PLACEHOLDERS = `id LIKE 'location-preadmission-%' AND updated_at_sync_tick = 0`;

export const STEPS: Steps = [
  {
    at: END,
    // Central only: a facility server receives the placeholders by sync.
    async check({ sequelize, serverType }: StepArgs) {
      if (serverType !== 'central') return false;
      const [{ exists }] = await sequelize.query<{ exists: boolean }>(
        `SELECT EXISTS (SELECT 1 FROM locations WHERE ${UNSTAMPED_PLACEHOLDERS}) AS exists;`,
        { type: QueryTypes.SELECT },
      );
      return exists;
    },
    async run({ sequelize, log }: StepArgs) {
      await sequelize.query(
        `UPDATE locations SET updated_at_sync_tick = 1 WHERE ${UNSTAMPED_PLACEHOLDERS};`,
        { type: QueryTypes.UPDATE },
      );
      log.info('requeuePreAdmissionLocations: placeholder locations marked for sync');
    },
  },
];
