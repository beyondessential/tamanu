import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import config from 'config';
import { cloneDeep } from 'es-toolkit/compat';
import { SETTINGS_SCOPES } from '@tamanu/constants';
import { ReadSettings } from '@tamanu/settings';
import { clearSettingsPskCache, ensureSettingsPsk } from '@tamanu/shared/utils/crypto';

import { initAppContext } from '../../../app/integrations/fiji-vrs';
import { createTestContext } from '../../utilities';

describe('VRS integration - connection details', () => {
  const CENTRAL = SETTINGS_SCOPES.CENTRAL;
  const originalConfig = cloneDeep(config.integrations.fijiVrs);
  let ctx;
  let Setting;

  beforeAll(async () => {
    ctx = await createTestContext();
    Setting = ctx.store.models.Setting;
    await ensureSettingsPsk(ctx.store.models.LocalSystemSecret);
    clearSettingsPskCache();
  });
  afterAll(async () => ctx.close());

  beforeEach(async () => {
    await Setting.destroy({ where: {}, force: true });
  });
  afterEach(() => {
    config.integrations.fijiVrs = cloneDeep(originalConfig);
  });

  const buildRemote = async () => {
    const appCtx = { store: ctx.store, settings: new ReadSettings(ctx.store.models) };
    await initAppContext(appCtx);
    return appCtx.integrations.fijiVrs.remote;
  };

  it('reads the host, username and password from settings', async () => {
    await Setting.set('integrations.fijiVrs.host', 'http://vrs.test:1234', CENTRAL);
    await Setting.set('integrations.fijiVrs.username', 'settings-user', CENTRAL);
    await Setting.setSecret('integrations.fijiVrs.password', 'settings-password', CENTRAL);

    expect(await buildRemote()).toMatchObject({
      host: 'http://vrs.test:1234',
      username: 'settings-user',
      password: 'settings-password',
    });
  });

  it('drops trailing slashes from the host', async () => {
    await Setting.set('integrations.fijiVrs.host', 'http://vrs.test:1234//', CENTRAL);

    expect((await buildRemote()).host).toBe('http://vrs.test:1234');
  });

  it('falls back to config for whatever has no setting recorded', async () => {
    config.integrations.fijiVrs = {
      ...originalConfig,
      username: 'config-user',
      password: 'config-password',
    };

    expect(await buildRemote()).toMatchObject({
      host: originalConfig.host,
      username: 'config-user',
      password: 'config-password',
    });
  });

  it('still builds the remote when the recorded password cannot be read', async () => {
    await Setting.set('integrations.fijiVrs.username', 'settings-user', CENTRAL);
    await Setting.set('integrations.fijiVrs.password', 'not-encrypted', CENTRAL);

    const remote = await buildRemote();
    expect(remote.username).toBe('settings-user');
    expect(remote.password).toBeUndefined();
  });

  it('prefers a recorded setting over config', async () => {
    config.integrations.fijiVrs = {
      ...originalConfig,
      username: 'config-user',
      password: 'config-password',
    };
    await Setting.set('integrations.fijiVrs.username', 'settings-user', CENTRAL);
    await Setting.setSecret('integrations.fijiVrs.password', 'settings-password', CENTRAL);

    expect(await buildRemote()).toMatchObject({
      username: 'settings-user',
      password: 'settings-password',
    });
  });
});
