import { NativeModules } from 'react-native';
import {
  type SecurityInfoModule,
  type StorageEncryptionStatus,
  ENCRYPTION_STATUS,
} from '~/types/SecurityInfo';

const SecurityInfoNativeModule: SecurityInfoModule = NativeModules.SecurityInfo;

const NATIVE_CALL_TIMEOUT_MS = 2000;

// Sync start and the app's startup security check both await these, so a native call that
// never settles must not hold either up.
async function callNative<T>(call: () => Promise<T>, fallback: T, description: string): Promise<T> {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      call(),
      new Promise<T>((_, reject) => {
        timeout = setTimeout(() => reject(new Error('timed out')), NATIVE_CALL_TIMEOUT_MS);
      }),
    ]);
  } catch (error) {
    console.warn(`Failed to ${description}:`, error);
    return fallback;
  } finally {
    clearTimeout(timeout);
  }
}

export function getStorageEncryptionStatus(): Promise<StorageEncryptionStatus> {
  return callNative(
    () => SecurityInfoNativeModule.getStorageEncryptionStatus(),
    { status: ENCRYPTION_STATUS.UNKNOWN, statusText: 'UNKNOWN' },
    'get storage encryption status',
  );
}

export function checkIsDeviceSecure(): Promise<boolean> {
  return callNative(
    () => SecurityInfoNativeModule.isDeviceSecure(),
    false,
    'check device security',
  );
}
