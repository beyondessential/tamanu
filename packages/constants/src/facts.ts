//! Keys for use in the LocalSystemFact table

import {
  MATERIALIZED_VIEW_LAST_REFRESHED_AT_KEY_NAMESPACE,
  MATERIALIZED_VIEWS,
} from './materializedView.js';

export const FACT_TIME_OFFSET = 'timeOffset';

// Internal sync facts
export const FACT_CURRENT_SYNC_TICK = 'currentSyncTick';
export const FACT_LAST_SUCCESSFUL_SYNC_PULL = 'lastSuccessfulSyncPull';
export const FACT_LAST_SUCCESSFUL_SYNC_PUSH = 'lastSuccessfulSyncPush';
export const FACT_LOOKUP_UP_TO_TICK = 'lastSuccessfulLookupTableUpdate';
export const FACT_SYNC_TRIGGER_CONTROL = 'syncTrigger';
export const FACT_LOOKUP_MODELS_TO_REBUILD = 'lookupModelsToRebuild';
export const FACT_LOOKUP_PATIENTS_TO_REBUILD = 'lookupPatientsToRebuild';

// Device identity facts
export const FACT_CENTRAL_HOST = 'syncHost';
export const FACT_SYNC_EMAIL = 'syncEmail';
export const FACT_SYNC_PASSWORD = 'syncPassword';
export const FACT_CURRENT_VERSION = 'currentVersion';
export const FACT_DEVICE_ID = 'deviceId';
export const FACT_DEVICE_KEY = 'deviceKey';
export const FACT_FACILITY_IDS = 'facilityIds';
export const FACT_META_SERVER_ID = 'metaServerId';

// The plaintext facts that tie a database to its server. forget_server_identity() deletes these,
// so changing the list needs a migration that recreates that function.
export const SERVER_IDENTITY_FACTS = [
  FACT_CENTRAL_HOST,
  FACT_SYNC_EMAIL,
  FACT_FACILITY_IDS,
  FACT_DEVICE_ID,
  FACT_META_SERVER_ID,
];

// Set once the central server has seeded settings from its legacy config, so the
// one-off migration doesn't re-run and resurrect a setting an operator has deleted.
export const FACT_CENTRAL_CONFIG_MIGRATED = 'centralConfigMigratedToSettings';

// Set once a facility server has snapshotted its facility-scoped config into the
// FacilitySettingMigration carrier to push up to central, so it runs only once.
export const FACT_FACILITY_CONFIG_MIGRATED = 'facilityConfigMigratedToSettings';

// Set once the central server has seeded the settings that left config after
// FACT_CENTRAL_CONFIG_MIGRATED had already run, so those keys are lifted once too.
export const FACT_CENTRAL_LATE_CONFIG_MIGRATED = 'centralLateConfigMigratedToSettings';

// The facility counterpart: set once the late facility-scoped keys are in the carrier.
export const FACT_FACILITY_LATE_CONFIG_MIGRATED = 'facilityLateConfigMigratedToSettings';

// Set once the central server has copied the Fiji VRS connection details from config,
// which became settings after both central migrations above had shipped.
export const FACT_FIJI_VRS_CONFIG_MIGRATED = 'fijiVrsConfigMigratedToSettings';

// Set once the central server has seeded its sync tuning settings from config.
export const FACT_CENTRAL_SYNC_CONFIG_MIGRATED = 'centralSyncConfigMigratedToSettings';

// Set once the central server has copied any config secrets still missing from settings,
// whatever the earlier config migrations recorded.
export const FACT_CENTRAL_CONFIG_SECRETS_RETRIED = 'centralConfigSecretsRetriedToSettings';

// Browser telemetry aggregation (spec: BTAG): the receipt time up to which raw
// spans have been rolled up (exclusive, ISO 8601), and the bucket size in
// minutes that rollup was using, so a change of size can finish the old size's
// buckets until the first boundary of the new one.
export const FACT_BROWSER_TELEMETRY_ROLLED_UP_TO = 'browserTelemetryRolledUpTo';
export const FACT_BROWSER_TELEMETRY_ROLLUP_BUCKET_MINUTES = 'browserTelemetryRollupBucketMinutes';

// mSupply integration
export const FACT_MSUPPLY_MED_INTEGRATION_ENABLED_AT = 'mSupplyMedIntegrationEnabledAt';

// Set once a facility server has derived the split medDispenseEnabled/stockOnHandEnabled
// settings from the legacy combined `integrations.mSupplyMed.enabled` flag, so the
// one-off migration runs only once per server.
export const FACT_MSUPPLY_INTEGRATION_SETTINGS_MIGRATED_FACILITY =
  'mSupplyIntegrationSettingsMigratedFacility';

// Deployment-wide pre-shared key that encrypts integration secrets in the
// settings table. Generated on central and pulled by facilities (settings sync
// central→facility, so a per-host key can't decrypt cross-server secrets). Held
// here encrypted at rest under the per-host config key, like the other secrets.
export const FACT_SETTINGS_PSK = 'settingsPsk';

// Random per-server secret the reporting/raw role passwords are derived from.
export const FACT_REPORTING_ROLE_SECRET = 'reportingRoleSecret';
// When that secret was last (re)generated, for automatic age-based rotation.
export const FACT_REPORTING_SECRET_ROTATED_AT = 'reportingSecretRotatedAt';

// Materialised views
export const FACT_MV_UPCOMING_VACCINATIONS = `${MATERIALIZED_VIEW_LAST_REFRESHED_AT_KEY_NAMESPACE}:${MATERIALIZED_VIEWS.UPCOMING_VACCINATIONS}`;

// spec: SLPWK#going-to-sleep
/**
 * Expiry of the supervisor's hold on scheduled tasks; null or past means no hold. The row is kept
 * once created, so tasks and the supervisor can lock it against each other.
 */
export const FACT_SCHEDULED_TASK_HOLD_UNTIL = 'scheduledTaskHoldUntil';
