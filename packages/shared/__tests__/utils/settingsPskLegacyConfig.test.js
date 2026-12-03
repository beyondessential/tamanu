const mockConfig = vi.hoisted(() => ({
  crypto: {},
  get(path) {
    return path.split('.').reduce((node, key) => node?.[key], this);
  },
}));
vi.mock('config', () => ({ default: mockConfig }));

import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { FACT_SETTINGS_PSK } from '@tamanu/constants';
import { encryptSecret, ensureSettingsPsk, generateSecretKey } from '../../src/utils/crypto';

const configureLegacyPsk = async psk => {
  const encrypted = await encryptSecret(mockConfig.keyBuffer, psk);
  Object.assign(mockConfig.crypto, { settingsPsk: encrypted });
};

const emptyStore = () => ({ get: vi.fn().mockResolvedValue(null), setIfAbsent: vi.fn() });

describe('ensureSettingsPsk with a legacy crypto.settingsPsk', () => {
  beforeAll(async () => {
    const keyFile = path.join(await fs.mkdtemp(path.join(os.tmpdir(), 'settings-psk-')), 'key');
    const keyBuffer = await generateSecretKey();
    await fs.writeFile(keyFile, keyBuffer);
    Object.assign(mockConfig, { keyBuffer, crypto: { keyFile } });
  });

  it('adopts a well-formed configured PSK', async () => {
    const psk = 'ab'.repeat(32);
    await configureLegacyPsk(psk);
    const store = emptyStore();

    await ensureSettingsPsk(store);

    expect(store.setIfAbsent).toHaveBeenCalledWith(FACT_SETTINGS_PSK, psk);
  });

  it('throws rather than store or replace a malformed configured PSK', async () => {
    await configureLegacyPsk('abc');
    const store = emptyStore();

    await expect(ensureSettingsPsk(store)).rejects.toThrow(/crypto\.settingsPsk/);
    expect(store.setIfAbsent).not.toHaveBeenCalled();
  });
});
