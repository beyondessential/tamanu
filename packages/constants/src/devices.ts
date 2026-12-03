export const DEVICE_TYPES = {
  CENTRAL_SERVER: 'central',
  FACILITY_SERVER: 'facility',
  MOBILE: 'mobile',
} as const;

export type DeviceType = (typeof DEVICE_TYPES)[keyof typeof DEVICE_TYPES];

// Android's DevicePolicyManager storage encryption statuses by name, plus UNKNOWN, which the
// device reports when it cannot read one.
export const STORAGE_ENCRYPTION_STATUSES = [
  'UNSUPPORTED',
  'INACTIVE',
  'ACTIVATING',
  'ACTIVE',
  'ACTIVE_DEFAULT_KEY',
  'ACTIVE_PER_USER',
  'UNKNOWN',
] as const;

export type StorageEncryptionStatusText = (typeof STORAGE_ENCRYPTION_STATUSES)[number];
