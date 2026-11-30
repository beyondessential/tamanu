export const USER_PREFERENCES_KEYS = {
  CLINICIAN_DASHBOARD_TASKING_TABLE_FILTER: 'clinicianDashboardTaskingTableFilter',
  ENCOUNTER_TAB_ORDERS: 'encounterTabOrders',
  SELECTED_GRAPHED_VITALS_ON_FILTER: 'selectedGraphedVitalsOnFilter',
  SELECTED_GRAPHED_CHARTS_ON_FILTER: 'selectedGraphedChartsOnFilter',
  SELECTED_CHART_TYPE_ID: 'selectedChartTypeId',
  LOCATION_BOOKING_FILTERS: 'locationBookingFilters',
  LOCATION_BOOKING_VIEW_TYPE: 'locationBookingViewType',
  OUTPATIENT_APPOINTMENT_FILTERS: 'outpatientAppointmentFilters',
  OUTPATIENT_APPOINTMENT_GROUP_BY: 'outpatientAppointmentGroupBy',
  LOCATION_ASSIGNMENT_SELECTED_FACILITY: 'locationAssignmentSelectedFacility',
  PATIENT_SEARCH_PARAMETERS: 'patientSearchParameters',
  LAB_REQUEST_SEARCH_PARAMETERS: 'labRequestSearchParameters',
  IMAGING_REQUEST_SEARCH_PARAMETERS: 'imagingRequestSearchParameters',
  MEDICATION_SEARCH_PARAMETERS: 'medicationSearchParameters',
};

// spec: TPAGE#remembered-page-size
// One preference per table, so a choice saved on one table never overwrites another's
export const TABLE_PAGE_SIZE_PREFERENCE_KEYS = {
  INPATIENTS: 'tablePageSize.inpatients',
  EMERGENCY_PATIENTS: 'tablePageSize.emergencyPatients',
  OUTPATIENTS: 'tablePageSize.outpatients',
  PRE_ADMISSIONS: 'tablePageSize.preAdmissions',
  BED_MANAGEMENT: 'tablePageSize.bedManagement',
  RECENTLY_DISCHARGED: 'tablePageSize.recentlyDischarged',
  ACTIVE_LAB_REQUESTS: 'tablePageSize.activeLabRequests',
  FINALISED_LAB_REQUESTS: 'tablePageSize.finalisedLabRequests',
  ACTIVE_IMAGING_REQUESTS: 'tablePageSize.activeImagingRequests',
  COMPLETED_IMAGING_REQUESTS: 'tablePageSize.completedImagingRequests',
  ACTIVE_MEDICATION_REQUESTS: 'tablePageSize.activeMedicationRequests',
  DISPENSED_MEDICATIONS: 'tablePageSize.dispensedMedications',
  IMMUNISATION_REGISTER: 'tablePageSize.immunisationRegister',
  PROGRAM_REGISTRY_PATIENTS: 'tablePageSize.programRegistryPatients',
  REFERENCE_DATA: 'tablePageSize.referenceData',
  USER_PROFILES: 'tablePageSize.userProfiles',
  ROLES: 'tablePageSize.roles',
  DESIGNATIONS: 'tablePageSize.designations',
  PROGRAM_FORMS: 'tablePageSize.programForms',
  PROGRAM_REGISTRIES: 'tablePageSize.programRegistries',
  TEMPLATES: 'tablePageSize.templates',
  SYNC_STATUS: 'tablePageSize.syncStatus',
  TRANSLATIONS: 'tablePageSize.translations',
  SYSTEM_ERRORS: 'tablePageSize.systemErrors',
};

// spec: TPAGE#remembered-sort
export const TABLE_SORT_PREFERENCE_KEYS = {
  [TABLE_PAGE_SIZE_PREFERENCE_KEYS.INPATIENTS]: 'tableSort.inpatients',
  [TABLE_PAGE_SIZE_PREFERENCE_KEYS.EMERGENCY_PATIENTS]: 'tableSort.emergencyPatients',
  [TABLE_PAGE_SIZE_PREFERENCE_KEYS.OUTPATIENTS]: 'tableSort.outpatients',
  [TABLE_PAGE_SIZE_PREFERENCE_KEYS.BED_MANAGEMENT]: 'tableSort.bedManagement',
  [TABLE_PAGE_SIZE_PREFERENCE_KEYS.RECENTLY_DISCHARGED]: 'tableSort.recentlyDischarged',
  [TABLE_PAGE_SIZE_PREFERENCE_KEYS.ACTIVE_LAB_REQUESTS]: 'tableSort.activeLabRequests',
  [TABLE_PAGE_SIZE_PREFERENCE_KEYS.FINALISED_LAB_REQUESTS]: 'tableSort.finalisedLabRequests',
  [TABLE_PAGE_SIZE_PREFERENCE_KEYS.ACTIVE_IMAGING_REQUESTS]: 'tableSort.activeImagingRequests',
  [TABLE_PAGE_SIZE_PREFERENCE_KEYS.COMPLETED_IMAGING_REQUESTS]:
    'tableSort.completedImagingRequests',
  [TABLE_PAGE_SIZE_PREFERENCE_KEYS.ACTIVE_MEDICATION_REQUESTS]:
    'tableSort.activeMedicationRequests',
  [TABLE_PAGE_SIZE_PREFERENCE_KEYS.DISPENSED_MEDICATIONS]: 'tableSort.dispensedMedications',
};
