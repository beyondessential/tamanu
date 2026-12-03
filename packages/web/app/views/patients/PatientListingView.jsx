import AddIcon from '@mui/icons-material/Add';
import React, { useCallback, useState } from 'react';
import { ENCOUNTER_TYPES, TABLE_PAGE_SIZE_PREFERENCE_KEYS } from '@tamanu/constants';
import { LocationCell } from '../../components/LocationCell';
import { usePatientNavigation } from '../../utils/usePatientNavigation';
import {
  AllPatientsSearchBar,
  ContentPane,
  PageContainer,
  PatientSearchBar,
  PreAdmissionSearchBar,
  SearchTableTitle,
  SearchTableWithPermissionCheck,
  TopBar,
} from '../../components';
import { RecentlyViewedPatientsList } from '../../components/RecentlyViewedPatientsList';
import { ButtonWithPermissionCheck } from '@tamanu/ui-components';
import { NewPatientModal } from './components';
import { PatientSearchEmptyState } from './components/PatientSearchEmptyState';
import { hasSearchCriteria } from '../../components/SearchBar/hasSearchCriteria';
import {
  clinician,
  culturalName,
  dateOfBirth,
  department,
  diet,
  displayId,
  inpatientSex,
  firstName,
  lastName,
  locationGroup,
  markedForSync,
  outstandingPortalForms,
  plannedAdmissionDate,
  sex,
  status,
  village,
} from './columns';
import { useAuth } from '../../contexts/Auth';
import { useSettings } from '../../contexts/Settings';
import { PatientSearchKeys, usePatientSearch } from '../../contexts/PatientSearch';
import { TranslatedText } from '../../components/Translation/TranslatedText';

const PATIENT_SEARCH_ENDPOINT = 'patient';

const LISTING_COLUMNS = [
  markedForSync,
  displayId,
  firstName,
  lastName,
  culturalName,
  dateOfBirth,
  { ...sex, sortable: true },
  village,
  status,
];

const location = {
  key: 'locationName',
  title: (
    <TranslatedText
      stringId="general.location.label"
      fallback="Location"
      data-testid="translatedtext-1hhe"
    />
  ),
  accessor: LocationCell,
};

const OUTPATIENT_COLUMNS = [
  markedForSync,
  displayId,
  firstName,
  lastName,
  dateOfBirth,
  { ...sex, sortable: true },
  { ...locationGroup, sortable: true },
  { ...location, sortable: true },
  { ...department, sortable: true },
  { ...clinician, sortable: true },
];

const INPATIENT_COLUMNS = [
  displayId,
  firstName,
  lastName,
  dateOfBirth,
  inpatientSex,
  { ...locationGroup, sortable: true },
  { ...location, sortable: true },
  { ...department, sortable: true },
  { ...clinician, sortable: true },
  { ...diet, sortable: false },
];

const PRE_ADMISSION_COLUMNS = [
  displayId,
  firstName,
  lastName,
  dateOfBirth,
  { ...sex, sortable: true },
  { ...plannedAdmissionDate, sortable: true },
  { ...department, sortable: true },
  { ...clinician, sortable: true },
];

const PRE_ADMISSION_INITIAL_SORT = { order: 'asc', orderBy: 'plannedAdmissionDate' };

const PatientTable = ({
  columns,
  fetchOptions,
  searchParameters,
  pageSizePreferenceKey,
  initialSort,
}) => {
  const { navigateToPatient } = usePatientNavigation();
  const { facilityId } = useAuth();
  const fetchOptionsWithSearchParameters = {
    ...searchParameters,
    ...fetchOptions,
    facilityId,
  };

  const handleViewPatient = row => {
    navigateToPatient(row.id);
  };

  return (
    <SearchTableWithPermissionCheck
      verb="list"
      noun="Patient"
      columns={columns}
      noDataMessage={
        <TranslatedText stringId="patientList.table.noData" fallback="No patients found" />
      }
      onRowClick={handleViewPatient}
      rowStyle={({ dateOfDeath }) => {
        // Style rows for deceased patients red
        return dateOfDeath ? '& > td:not(:first-child) { color: #ed333a; }' : '';
      }}
      fetchOptions={fetchOptionsWithSearchParameters}
      endpoint={PATIENT_SEARCH_ENDPOINT}
      pageSizePreferenceKey={pageSizePreferenceKey}
      initialSort={initialSort}
      data-testid="searchtablewithpermissioncheck-qyht"
    />
  );
};

const NewPatientButton = ({ onCreateNewPatient }) => {
  const { navigateToPatient } = usePatientNavigation();
  const [isCreatingPatient, setCreatingPatient] = useState(false);
  const hideModal = useCallback(() => setCreatingPatient(false), [setCreatingPatient]);

  const showNewPatient = useCallback(() => {
    setCreatingPatient(true);
  }, []);

  const handleCreateNewPatient = newPatient => {
    setCreatingPatient(false);
    if (onCreateNewPatient) {
      onCreateNewPatient(newPatient.id);
    }
    navigateToPatient(newPatient.id);
  };

  return (
    <>
      <ButtonWithPermissionCheck
        variant="outlined"
        color="primary"
        verb="create"
        noun="Patient"
        onClick={showNewPatient}
        data-testid="buttonwithpermissioncheck-itoq"
        startIcon={<AddIcon />}
      >
        <TranslatedText
          stringId="patientList.action.add"
          fallback="Add new patient"
          data-testid="translatedtext-x0v7"
        />
      </ButtonWithPermissionCheck>
      <NewPatientModal
        title="New patient"
        open={isCreatingPatient}
        onCancel={hideModal}
        onCreateNewPatient={handleCreateNewPatient}
        data-testid="newpatientmodal-za1g"
      />
    </>
  );
};

export const PatientListingView = ({ onViewPatient }) => {
  const [searchParameters, setSearchParameters] = useState({});

  const { facilityId, ability } = useAuth();
  // Without list permission the table shows its own no-permission message instead. While auth
  // reloads, ability is briefly unset, and the empty state holds rather than loading every patient.
  const isListingDenied = ability?.can?.('list', 'Patient') === false;
  const isAwaitingSearch = !isListingDenied && !hasSearchCriteria(searchParameters);

  return (
    <PageContainer data-testid="pagecontainer-bbim">
      <TopBar
        title={
          <TranslatedText
            stringId="patientList.default.title"
            fallback="Patient listing"
            data-testid="translatedtext-sjbd"
          />
        }
        data-testid="topbar-asng"
      >
        <NewPatientButton onCreateNewPatient={onViewPatient} data-testid="newpatientbutton-dnh4" />
      </TopBar>
      <RecentlyViewedPatientsList data-testid="recentlyviewedpatientslist-oe2h" />
      <ContentPane data-testid="contentpane-2462">
        <SearchTableTitle data-testid="searchtabletitle-bxti">
          <TranslatedText
            stringId="patientList.search.title"
            fallback="Patient search"
            data-testid="translatedtext-6znv"
          />
        </SearchTableTitle>
        <AllPatientsSearchBar
          onSearch={setSearchParameters}
          data-testid="allpatientssearchbar-f491"
        />
        {isAwaitingSearch ? (
          <PatientSearchEmptyState />
        ) : (
          <PatientTable
            onViewPatient={onViewPatient}
            fetchOptions={{ matchSecondaryIds: true }}
            searchParameters={{ isAllPatientsListing: true, facilityId, ...searchParameters }}
            columns={LISTING_COLUMNS}
            data-testid="patienttable-l8c2"
          />
        )}
      </ContentPane>
    </PageContainer>
  );
};

export const AdmittedPatientsView = () => {
  const { searchParameters, setSearchParameters } = usePatientSearch(
    PatientSearchKeys.AdmittedPatientsView,
  );
  const { facilityId } = useAuth();

  return (
    <PageContainer data-testid="pagecontainer-w0m4">
      <TopBar
        title={
          <TranslatedText
            stringId="patientList.inpatient.title"
            fallback="Admitted patient listing"
            data-testid="translatedtext-ia8g"
          />
        }
        data-testid="topbar-7iok"
      />
      <RecentlyViewedPatientsList
        encounterType="admission"
        data-testid="recentlyviewedpatientslist-x5ge"
      />
      <ContentPane data-testid="contentpane-1uj0">
        <SearchTableTitle data-testid="searchtabletitle-v9md">
          <TranslatedText
            stringId="patientList.search.title"
            fallback="Patient search"
            data-testid="translatedtext-6yf6"
          />
        </SearchTableTitle>
        <PatientSearchBar
          onSearch={setSearchParameters}
          searchParameters={searchParameters}
          isInpatient
          data-testid="patientsearchbar-0j57"
        />
        <PatientTable
          fetchOptions={{ inpatient: 1 }}
          searchParameters={{ facilityId, ...searchParameters }}
          columns={INPATIENT_COLUMNS}
          pageSizePreferenceKey={TABLE_PAGE_SIZE_PREFERENCE_KEYS.INPATIENTS}
          data-testid="patienttable-w4sz"
        />
      </ContentPane>
    </PageContainer>
  );
};

export const OutpatientsView = () => {
  const { searchParameters, setSearchParameters } = usePatientSearch(
    PatientSearchKeys.OutpatientsView,
  );
  const { facilityId } = useAuth();

  return (
    <PageContainer data-testid="pagecontainer-4smw">
      <TopBar
        title={
          <TranslatedText
            stringId="patientList.outpatient.title"
            fallback="Outpatient listing"
            data-testid="translatedtext-23gz"
          />
        }
        data-testid="topbar-a2n3"
      />
      <RecentlyViewedPatientsList
        encounterType={[ENCOUNTER_TYPES.CLINIC, ENCOUNTER_TYPES.IMAGING]}
        data-testid="recentlyviewedpatientslist-ymdi"
      />
      <ContentPane data-testid="contentpane-szs6">
        <SearchTableTitle data-testid="searchtabletitle-09n6">
          <TranslatedText
            stringId="patientList.search.title"
            fallback="Patient search"
            data-testid="translatedtext-zx9n"
          />
        </SearchTableTitle>
        <PatientSearchBar
          onSearch={setSearchParameters}
          searchParameters={searchParameters}
          data-testid="patientsearchbar-rk17"
        />
        <PatientTable
          fetchOptions={{ outpatient: 1 }}
          searchParameters={{ facilityId, ...searchParameters }}
          columns={OUTPATIENT_COLUMNS}
          pageSizePreferenceKey={TABLE_PAGE_SIZE_PREFERENCE_KEYS.OUTPATIENTS}
          data-testid="patienttable-18bx"
        />
      </ContentPane>
    </PageContainer>
  );
};

export const PreAdmissionsView = () => {
  const { searchParameters, setSearchParameters } = usePatientSearch(
    PatientSearchKeys.PreAdmissionsView,
  );
  const { facilityId } = useAuth();
  const { getSetting } = useSettings();
  const columns = getSetting('features.patientPortal')
    ? [...PRE_ADMISSION_COLUMNS, outstandingPortalForms]
    : PRE_ADMISSION_COLUMNS;

  return (
    <PageContainer>
      <TopBar
        title={<TranslatedText stringId="patientList.preAdmission.title" fallback="Pre-admissions" />}
      />
      <RecentlyViewedPatientsList encounterType={ENCOUNTER_TYPES.PRE_ADMISSION} />
      <ContentPane>
        <SearchTableTitle>
          <TranslatedText stringId="patientList.search.title" fallback="Patient search" />
        </SearchTableTitle>
        <PreAdmissionSearchBar onSearch={setSearchParameters} searchParameters={searchParameters} />
        <PatientTable
          fetchOptions={{ preAdmission: 1 }}
          searchParameters={{ facilityId, ...searchParameters }}
          columns={columns}
          initialSort={PRE_ADMISSION_INITIAL_SORT}
          pageSizePreferenceKey={TABLE_PAGE_SIZE_PREFERENCE_KEYS.PRE_ADMISSIONS}
        />
      </ContentPane>
    </PageContainer>
  );
};
