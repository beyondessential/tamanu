import config from 'config';
import type { QueryInterface } from 'sequelize';
import { selectFacilityIds } from '@tamanu/utils/selectFacilityIds';
import {
  PRE_ADMISSION_LOCATION_NAME,
  VISIBILITY_STATUSES,
} from '@tamanu/constants';

// Central only: locations are PULL_FROM_CENTRAL, so a facility server receives these rows by sync
// and must not author its own. Facilities created later get theirs from the Facility afterCreate hook.
// The sync tick trigger is off during migrations, so these rows are left unstamped; the upgrade step
// requeuePreAdmissionLocations marks them for sync afterwards.
export async function up(query: QueryInterface): Promise<void> {
  const isFacilityServer = Boolean(selectFacilityIds(config));
  if (isFacilityServer) {
    return;
  }

  await query.sequelize.query(
    `
      INSERT INTO locations (id, code, name, facility_id, visibility_status)
      SELECT 'location-preadmission-' || id, 'preadmission-' || id, :name, id, :visibilityStatus
      FROM facilities
      WHERE deleted_at IS NULL
      ON CONFLICT (id) DO NOTHING
    `,
    {
      replacements: {
        name: PRE_ADMISSION_LOCATION_NAME,
        visibilityStatus: VISIBILITY_STATUSES.SYSTEM,
      },
    },
  );
}

export async function down(query: QueryInterface): Promise<void> {
  if (selectFacilityIds(config)) {
    return;
  }

  // DESTRUCTIVE: removes every placeholder no encounter references, including any that
  // existed before this migration ran; those still referenced by an encounter are kept.
  await query.sequelize.query(`
    DELETE FROM locations
    WHERE id LIKE 'location-preadmission-%'
      AND NOT EXISTS (SELECT 1 FROM encounters WHERE encounters.location_id = locations.id)
  `);
}
