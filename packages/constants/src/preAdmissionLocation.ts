// Each facility has one hidden placeholder location holding its pre-admissions, with an id and code
// derived from the facility id so either server can find it without a lookup.
// spec: specs/encounters/pre-admission.md

const PRE_ADMISSION_LOCATION_ID_PREFIX = 'location-preadmission-';
const PRE_ADMISSION_LOCATION_CODE_PREFIX = 'preadmission-';

export const PRE_ADMISSION_LOCATION_NAME = 'Pre-admission';

export const getPreAdmissionLocationId = (facilityId: string) =>
  `${PRE_ADMISSION_LOCATION_ID_PREFIX}${facilityId}`;

export const getPreAdmissionLocationCode = (facilityId: string) =>
  `${PRE_ADMISSION_LOCATION_CODE_PREFIX}${facilityId}`;

export const isPreAdmissionLocationId = (locationId?: string | null) =>
  typeof locationId === 'string' && locationId.startsWith(PRE_ADMISSION_LOCATION_ID_PREFIX);

export const isPreAdmissionLocationCode = (code?: string | null) =>
  typeof code === 'string' && code.startsWith(PRE_ADMISSION_LOCATION_CODE_PREFIX);
