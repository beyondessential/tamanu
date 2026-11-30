import { NativeModules } from 'react-native';
import {
  type SecurityInfoModule,
  type StorageEncryptionStatus,
  ENCRYPTION_STATUS,
} from '~/types/SecurityInfo';

const SecurityInfoNativeModule: SecurityInfoModule = NativeModules.SecurityInfo;

const STORAGE_ENCRYPTION_TIMEOUT_MS = 2000;

const UNKNOWN_STORAGE_ENCRYPTION: StorageEncryptionStatus = {
  status: ENCRYPTION_STATUS.UNKNOWN,
  statusText: 'UNKNOWN',
};

// Sync start awaits this, so a native call that never settles must not hold it up.
export async function getStorageEncryptionStatus(): Promise<StorageEncryptionStatus> {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      SecurityInfoNativeModule.getStorageEncryptionStatus(),
      new Promise<StorageEncryptionStatus>((_, reject) => {
        timeout = setTimeout(() => reject(new Error('timed out')), STORAGE_ENCRYPTION_TIMEOUT_MS);
      }),
    ]);
  } catch (error) {
    console.warn('Failed to get storage encryption status:', error);
    return UNKNOWN_STORAGE_ENCRYPTION;
  } finally {
    clearTimeout(timeout);
  }
}

export async function checkIsDeviceSecure(): Promise<boolean> {
  try {
    return await SecurityInfoNativeModule.isDeviceSecure();
  } catch (error) {
    console.warn('Failed to check device security:', error);
    return false;
  }
}
