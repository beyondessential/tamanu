import { NativeModules } from 'react-native';
import { type SecurityInfoModule, type StorageEncryptionStatus } from '~/types/SecurityInfo';

const SecurityInfoNativeModule: SecurityInfoModule = NativeModules.SecurityInfo;

export async function getStorageEncryptionStatus(): Promise<StorageEncryptionStatus> {
  try {
    return await SecurityInfoNativeModule.getStorageEncryptionStatus();
  } catch (error) {
    console.warn('Failed to get storage encryption status:', error);
    return {
      status: 6,
      statusText: 'UNKNOWN',
    };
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
