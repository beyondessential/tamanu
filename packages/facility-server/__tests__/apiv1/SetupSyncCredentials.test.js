import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEVICE_SCOPES,
  FACT_CENTRAL_HOST,
  FACT_FACILITY_IDS,
  FACT_SYNC_EMAIL,
  FACT_SYNC_PASSWORD,
  FACT_SETTINGS_PSK,
} from '@tamanu/constants';
import { getSettingsPskKeyBuffer } from '@tamanu/shared/utils/crypto';

// A central that accepts the administrator and mints a sync user, and accepts that sync user's
// login unless the test says otherwise. Subclassed rather than replaced, so the test context's
// own connection still builds.
const MINTED_EMAIL = 'sync.minted@sync.tamanu';
const central = vi.hoisted(() => ({
  logins: [],
  provisions: 0,
  rejectsSyncUser: false,
  settingsPsk: undefined,
}));
vi.mock('@tamanu/api-client', async importOriginal => {
  const original = await importOriginal();
  class TamanuApi extends original.TamanuApi {
    async login(email, _password, { scopes } = {}) {
      central.logins.push({ email, scopes });
      if (email === MINTED_EMAIL && central.rejectsSyncUser) {
        throw new Error('invalid credentials');
      }
      return { ability: { can: () => true } };
    }

    async post(endpoint) {
      if (endpoint === 'admin/syncCredentials') {
        central.provisions += 1;
        return {
          email: MINTED_EMAIL,
          password: 'minted-password',
          settingsPsk: central.settingsPsk,
        };
      }
      throw new Error(`Unexpected request to ${endpoint}`);
    }
  }
  return { ...original, TamanuApi };
});

vi.mock('../../app/serverConfig', async importOriginal => ({
  ...(await importOriginal()),
  isServerConfigured: () => false,
  getDeclaredHost: () => null,
  getDeclaredFacilityIds: () => null,
}));

const { createTestContext } = await import('../utilities');

const ENDPOINT = '/api/public/setup/sync';
const FACILITY_ID = 'setup-sync-credentials-facility';

// spec: FSETUP#setup-wizard
describe('setup wizard sync credentials', () => {
  let ctx;
  let baseApp;
  let models;

  const submit = () =>
    baseApp.post(ENDPOINT).send({
      host: 'https://central.setup.example.com',
      email: 'admin@example.com',
      password: 'sup3r-secret-pw',
      facilityIds: [FACILITY_ID],
    });

  const resetConfiguration = async () => {
    for (const fact of [FACT_CENTRAL_HOST, FACT_SYNC_EMAIL, FACT_FACILITY_IDS]) {
      await models.LocalSystemFact.set(fact, null);
    }
    await models.LocalSystemSecret.destroy({
      where: { key: [FACT_SYNC_PASSWORD, FACT_SETTINGS_PSK] },
      force: true,
    });
  };

  beforeAll(async () => {
    ctx = await createTestContext();
    baseApp = ctx.baseApp;
    models = ctx.models;
  });

  const seedGlobalSetting = key =>
    ctx.sequelize.query(`INSERT INTO settings (id, key, value) VALUES (:id, :key, 'true')`, {
      replacements: { id: crypto.randomUUID(), key },
    });
  const settingExists = async key => Boolean(await models.Setting.findOne({ where: { key } }));
  beforeEach(async () => {
    central.logins.length = 0;
    central.provisions = 0;
    central.rejectsSyncUser = false;
    central.settingsPsk = undefined;
    await resetConfiguration();
  });
  afterAll(async () => {
    await resetConfiguration();
    await ctx.close();
  });

  it('logs in as the minted sync user before saving the configuration', async () => {
    const result = await submit();

    expect(result).toHaveSucceeded();
    expect(central.logins).toContainEqual({
      email: MINTED_EMAIL,
      scopes: [DEVICE_SCOPES.SYNC_CLIENT],
    });
    expect(await models.LocalSystemFact.get(FACT_SYNC_EMAIL)).toBe(MINTED_EMAIL);
  });

  it('stores the settings PSK central sends and reads it without a restart', async () => {
    const psk = 'ab'.repeat(32);
    central.settingsPsk = psk;

    expect(await submit()).toHaveSucceeded();

    expect(await models.LocalSystemSecret.get(FACT_SETTINGS_PSK)).toBe(psk);
    expect((await getSettingsPskKeyBuffer()).toString('hex')).toBe(psk);
  });

  it('completes without a settings PSK when central sends none', async () => {
    expect(await submit()).toHaveSucceeded();

    expect(await models.LocalSystemSecret.get(FACT_SETTINGS_PSK)).toBeNull();
  });

  it('completes without storing a malformed settings PSK from central', async () => {
    central.settingsPsk = 'abc';

    expect(await submit()).toHaveSucceeded();

    expect(await models.LocalSystemSecret.get(FACT_SETTINGS_PSK)).toBeNull();
  });

  it('clears global settings the server added before it was set up', async () => {
    const key = 'features.setupWizardTestSeeded';
    await seedGlobalSetting(key);

    expect(await submit()).toHaveSucceeded();

    expect(await settingExists(key)).toBe(false);
  });

  // isServerConfigured is mocked false throughout, as it is on an API process that did not
  // handle the first submit.
  it('does not provision again when another process has already configured the server', async () => {
    expect(await submit()).toHaveSucceeded();

    const result = await submit();

    expect(result.status).toBe(409);
    expect(central.provisions).toBe(1);
  });

  it('completes on a server holding a sync email but no facilities', async () => {
    await models.LocalSystemFact.set(FACT_SYNC_EMAIL, 'legacy-admin@example.com');

    expect(await submit()).toHaveSucceeded();

    expect(await models.LocalSystemFact.get(FACT_SYNC_EMAIL)).toBe(MINTED_EMAIL);
  });

  it('stops asking for setup once another process has configured the server', async () => {
    const setupRequired = async () => (await baseApp.get('/api/public/ping')).body.setupRequired;
    expect(await setupRequired()).toBe(true);

    expect(await submit()).toHaveSucceeded();

    expect(await setupRequired()).toBe(false);
  });

  it('stays unconfigured when central refuses the minted sync user', async () => {
    central.rejectsSyncUser = true;

    const result = await submit();

    expect(result.status).toBe(502);
    expect(result.body.error.message).toBe(
      'Could not log in to the central server with the new sync credentials',
    );
    expect(await models.LocalSystemFact.get(FACT_SYNC_EMAIL)).toBeNull();
  });
});
