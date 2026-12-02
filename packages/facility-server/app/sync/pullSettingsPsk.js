import { FACT_SETTINGS_PSK } from '@tamanu/constants';
import { log } from '@tamanu/shared/services/logging';
import { storeSettingsPsk } from '@tamanu/shared/utils/crypto';

// Central owns the deployment-wide settings PSK and facilities pull it: settings
// sync central→facility, so a per-host key can't decrypt cross-server secrets.
// Runs off the back of a completed sync session, where central is reachable and
// the connection is already authenticated.
export async function pullSettingsPsk({ models: { LocalSystemSecret }, centralServer }) {
  if (await LocalSystemSecret.get(FACT_SETTINGS_PSK)) return;

  const { settingsPsk } = await centralServer.fetch('admin/settingsPsk');
  if (!settingsPsk) {
    log.warn('pullSettingsPsk: central returned no settings PSK');
    return;
  }
  if (await storeSettingsPsk(LocalSystemSecret, settingsPsk)) {
    log.info('pullSettingsPsk: settings PSK stored from central');
  }
}
