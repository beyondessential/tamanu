import { VISIBILITY_STATUSES } from './importable.js';
import { COLORS } from './colors.js';

export const LAB_REQUEST_STATUSES = {
  RECEPTION_PENDING: 'reception_pending',
  RESULTS_PENDING: 'results_pending',
  INTERIM_RESULTS: 'interim_results',
  TO_BE_VERIFIED: 'to_be_verified',
  VERIFIED: 'verified',
  PUBLISHED: 'published',
  CANCELLED: 'cancelled',
  REJECTED: 'rejected',
  INVALIDATED: 'invalidated',
  DELETED: 'deleted',
  SAMPLE_NOT_COLLECTED: 'sample-not-collected',
  ENTERED_IN_ERROR: 'entered-in-error',
};

export const INTERIM_LAB_REQUEST_STATUSES = [
  LAB_REQUEST_STATUSES.RECEPTION_PENDING,
  LAB_REQUEST_STATUSES.RESULTS_PENDING,
  LAB_REQUEST_STATUSES.INTERIM_RESULTS,
  LAB_REQUEST_STATUSES.TO_BE_VERIFIED,
];

// The statuses an encounter's results printout covers. A request at any other status has produced
// no results yet, has had them withdrawn, or — at To be verified — holds results the lab has not
// yet stood behind. A single request prints from its own view at any of those statuses.
export const ENCOUNTER_PRINTOUT_LAB_REQUEST_STATUSES = [
  LAB_REQUEST_STATUSES.PUBLISHED,
  LAB_REQUEST_STATUSES.VERIFIED,
  LAB_REQUEST_STATUSES.INTERIM_RESULTS,
];

export const LAB_REQUEST_STATUS_LABELS = {
  [LAB_REQUEST_STATUSES.RECEPTION_PENDING]: 'Reception pending',
  [LAB_REQUEST_STATUSES.RESULTS_PENDING]: 'Results pending',
  [LAB_REQUEST_STATUSES.INTERIM_RESULTS]: 'Interim results',
  [LAB_REQUEST_STATUSES.TO_BE_VERIFIED]: 'To be verified',
  [LAB_REQUEST_STATUSES.VERIFIED]: 'Verified',
  [LAB_REQUEST_STATUSES.PUBLISHED]: 'Published',
  [LAB_REQUEST_STATUSES.SAMPLE_NOT_COLLECTED]: 'Sample not collected',
  [LAB_REQUEST_STATUSES.CANCELLED]: 'Cancelled',
  [LAB_REQUEST_STATUSES.REJECTED]: 'Rejected',
  [LAB_REQUEST_STATUSES.INVALIDATED]: 'Invalidated',
  [LAB_REQUEST_STATUSES.DELETED]: 'Deleted',
  [LAB_REQUEST_STATUSES.ENTERED_IN_ERROR]: 'Entered in error',
};

export const LAB_REQUEST_STATUS_CONFIG = {
  [LAB_REQUEST_STATUSES.RECEPTION_PENDING]: {
    color: COLORS.pink,
  },
  [LAB_REQUEST_STATUSES.RESULTS_PENDING]: {
    color: COLORS.darkOrange,
  },
  [LAB_REQUEST_STATUSES.INTERIM_RESULTS]: {
    color: '#006278',
  },
  [LAB_REQUEST_STATUSES.TO_BE_VERIFIED]: {
    color: COLORS.metallicYellow,
  },
  [LAB_REQUEST_STATUSES.VERIFIED]: {
    color: COLORS.blue,
  },
  [LAB_REQUEST_STATUSES.PUBLISHED]: {
    color: COLORS.green,
  },
  [LAB_REQUEST_STATUSES.SAMPLE_NOT_COLLECTED]: {
    color: COLORS.purple,
  },
  [LAB_REQUEST_STATUSES.CANCELLED]: {
    color: COLORS.grey,
  },
  [LAB_REQUEST_STATUSES.REJECTED]: {
    color: COLORS.red,
  },
  [LAB_REQUEST_STATUSES.INVALIDATED]: {
    color: COLORS.grey,
  },
  [LAB_REQUEST_STATUSES.DELETED]: {
    color: COLORS.grey,
  },
  [LAB_REQUEST_STATUSES.ENTERED_IN_ERROR]: {
    color: COLORS.red,
    background: '#FFCEC7',
  },
  unknown: {
    label: 'Unknown',
    color: COLORS.grey,
  },
};

export const LAB_TEST_RESULT_TYPES = {
  FREE_TEXT: 'FreeText',
  NUMBER: 'Number',
  SELECT: 'Select',
};

export const LAB_REQUEST_FORM_TYPES = {
  PANEL: 'panel',
  INDIVIDUAL: 'individual',
  SUPERSET: 'superset',
};

export const LAB_TEST_TYPE_VISIBILITY_STATUSES = {
  CURRENT: VISIBILITY_STATUSES.CURRENT,
  HISTORICAL: VISIBILITY_STATUSES.HISTORICAL,
  MERGED: VISIBILITY_STATUSES.MERGED,
  PANEL_ONLY: 'panelOnly',
  // Exists in reference data only so a LIMS can attach reflex results to a request; never ordered
  // as an individual test or added to a panel.
  REFLEX_TEST: 'reflexTest',
};

export const VISIBILITY_STATUS_LABELS = {
  [LAB_TEST_TYPE_VISIBILITY_STATUSES.CURRENT]: 'Current',
  [LAB_TEST_TYPE_VISIBILITY_STATUSES.HISTORICAL]: 'Historical',
  [LAB_TEST_TYPE_VISIBILITY_STATUSES.MERGED]: 'Merged',
  [LAB_TEST_TYPE_VISIBILITY_STATUSES.PANEL_ONLY]: 'Panel only',
  [LAB_TEST_TYPE_VISIBILITY_STATUSES.REFLEX_TEST]: 'Reflex test',
};

// These are the status groupings for the versions of lab request table that filter by different statuses
export const LAB_REQUEST_TABLE_STATUS_GROUPINGS: {
  ACTIVE: string[];
  COMPLETED: string[];
} = {
  ACTIVE: [
    LAB_REQUEST_STATUSES.RECEPTION_PENDING,
    LAB_REQUEST_STATUSES.RESULTS_PENDING,
    LAB_REQUEST_STATUSES.INTERIM_RESULTS,
    LAB_REQUEST_STATUSES.SAMPLE_NOT_COLLECTED,
    LAB_REQUEST_STATUSES.TO_BE_VERIFIED,
    LAB_REQUEST_STATUSES.VERIFIED,
  ],
  COMPLETED: [
    LAB_REQUEST_STATUSES.PUBLISHED,
    LAB_REQUEST_STATUSES.INVALIDATED,
    LAB_REQUEST_STATUSES.REJECTED,
  ],
};

export const INVOICEABLE_LAB_REQUEST_STATUSES = [
  LAB_REQUEST_STATUSES.RESULTS_PENDING,
  LAB_REQUEST_STATUSES.INTERIM_RESULTS,
  LAB_REQUEST_STATUSES.TO_BE_VERIFIED,
  LAB_REQUEST_STATUSES.VERIFIED,
  LAB_REQUEST_STATUSES.PUBLISHED,
  LAB_REQUEST_STATUSES.INVALIDATED,
];
