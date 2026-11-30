import { NativeModules } from 'react-native';
import { checkIsDeviceSecure, getStorageEncryptionStatus } from './securityInfo';

jest.mock('react-native', () => ({
  NativeModules: {
    SecurityInfo: { getStorageEncryptionStatus: jest.fn(), isDeviceSecure: jest.fn() },
  },
}));

const nativeGetStatus = NativeModules.SecurityInfo.getStorageEncryptionStatus as jest.Mock;
const nativeIsDeviceSecure = NativeModules.SecurityInfo.isDeviceSecure as jest.Mock;

describe('getStorageEncryptionStatus', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it("returns the device's status", async () => {
    nativeGetStatus.mockResolvedValue({ status: 3, statusText: 'ACTIVE' });
    await expect(getStorageEncryptionStatus()).resolves.toEqual({
      status: 3,
      statusText: 'ACTIVE',
    });
  });

  it('reports UNKNOWN when the native call fails', async () => {
    nativeGetStatus.mockRejectedValue(new Error('no module'));
    await expect(getStorageEncryptionStatus()).resolves.toEqual({
      status: 6,
      statusText: 'UNKNOWN',
    });
  });

  it('reports UNKNOWN when the native call never answers', async () => {
    nativeGetStatus.mockReturnValue(new Promise(() => {}));
    const result = getStorageEncryptionStatus();
    jest.advanceTimersByTime(2000);
    await expect(result).resolves.toEqual({ status: 6, statusText: 'UNKNOWN' });
  });
});

describe('checkIsDeviceSecure', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('reports insecure when the native call never answers', async () => {
    nativeIsDeviceSecure.mockReturnValue(new Promise(() => {}));
    const result = checkIsDeviceSecure();
    jest.advanceTimersByTime(2000);
    await expect(result).resolves.toBe(false);
  });
});
