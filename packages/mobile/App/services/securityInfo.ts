import { NativeModules } from 'react-native';
import { type SecurityInfoModule, type StorageEncryptionStatus } from '~/types/SecurityInfo';

const SecurityInfoNativeModule: SecurityInfoModule = NativeModules.SecurityInfo;

const NATIVE_CALL_TIMEOUT_MS = 2000;

// Sign-in and the app's startup security check both await these, so a native call that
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

// Null when the device could not be asked, which is not the device reporting UNKNOWN.
export function getStorageEncryptionStatus(): Promise<StorageEncryptionStatus | null> {
  return callNative<StorageEncryptionStatus | null>(
    () => SecurityInfoNativeModule.getStorageEncryptionStatus(),
    null,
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
