import React, { useState } from 'react';
import { route } from '@tamanu/api-client';
import styled from 'styled-components';
import { useQueryClient } from '@tanstack/react-query';
import GetAppIcon from '@mui/icons-material/GetApp';
import { Box, IconButton } from '@material-ui/core';

import { ENCOUNTER_TYPE_LABELS, ENCOUNTER_TYPES } from '@tamanu/constants';
import { TranslationContext, useTranslation, VisuallyHidden } from '@tamanu/ui-components';
import { Colors } from '../constants/styles';
import { DataFetchingTable } from './Table';
import { DateDisplay } from './DateDisplay';
import { MarkPatientForSync, PatientNotMarkedForSync } from './MarkPatientForSync';
import { LocationGroupCell } from './LocationCell';
import { LimitedLinesCell } from './FormattedTableCell';
import { TranslatedText } from './Translation/TranslatedText';
import { DeleteEncounterModal } from '../views/patients/components/DeleteEncounterModal';
import { MenuButton } from './MenuButton';
import { useSyncState } from '../contexts/SyncState';
import { useRefreshCount } from '../hooks/useRefreshCount';
import { useAuth } from '../contexts/Auth';
import { TranslatedEnum, TranslatedReferenceData } from './Translation/index.js';
import { Heading4 } from './Typography.js';
import { getEncounterTypeColor, getPatientStatus } from '../utils/getPatientStatus.js';
import { ThemedTooltip } from './Tooltip.jsx';
import { NoteModalActionBlocker } from './NoteModalActionBlocker.jsx';
import { PatientHistorySearch } from './PatientHistorySearch.jsx';
import { usePatientSearchParameters } from '../contexts/PatientViewSearchParameters.jsx';

const DateWrapper = styled.div`
  position: relative;
  min-width: 90px;
  min-height: 36px;
  display: flex;
  align-items: center;
`;

const FacilityWrapper = styled.div`
  min-width: 100px;
`;

const ReasonForEncounterWrapper = styled.div`
  min-width: 200px;
`;

const StyledTable = styled(DataFetchingTable)`
  box-shadow: none;
  padding: 0 21px;
  .MuiTableCell-head {
    border-top: 1px solid ${Colors.outline};
    background-color: ${Colors.white};
    padding-top: 8px;
    padding-bottom: 8px;
    span {
      font-weight: 400;
      color: ${Colors.midText};
    }
    padding-left: 6px;
    padding-right: 6px;
    &:first-child {
      padding-left: 0px;
    }
    &:last-child {
      padding: 0;
      width: 22px;
    }
  }
  .MuiTableRow-root {
    &:not(.statusRow):hover:not(:has(.menu-container:hover)) {
      .MuiTableCell-body {
        &:first-child {
          &:before {
            content: '';
            position: absolute;
            top: 0;
            left: -6px;
            border-radius: 5px 0 0 5px;
            display: block;
            width: 6px;
            height: 100%;
            background-color: ${Colors.veryLightBlue};
          }
        }
        &:last-child {
          &:after {
            content: '';
            position: absolute;
            top: 0;
            right: -6px;
            border-radius: 0 5px 5px 0;
            display: block;
            width: 6px;
            height: 100%;
            background-color: ${Colors.veryLightBlue};
          }
        }
      }
    }
  }
  .MuiTableCell-body {
    padding-top: 11px;
    padding-bottom: 11px;
    padding-left: 6px;
    padding-right: 6px;
    position: relative;
    &:first-child {
      padding-left: 0px;
    }
    &:last-child {
      padding: 0;
      width: 22px;
    }
  }
  .MuiTableBody-root .MuiTableRow-root {
    &:hover:has(.menu-container:hover) {
      background-color: transparent;
    }
  }
  .MuiTableFooter-root {
    background-color: ${Colors.white};
    .MuiPagination-root {
      padding-top: 6px;
      padding-bottom: 6px;
      margin-right: 0;
    }
    .MuiTableCell-footer {
      padding-left: 0px;
    }
  }
`;

const StatusIndicator = styled.div`
  position: absolute;
  top: -3px;
  left: -11px;
  width: 5px;
  height: 44px;
  border-radius: 10px;
  background-color: ${p => p.$color ?? Colors.white};
  ${p => (p.$color ? '' : `border: 1px solid ${Colors.primary};`)}
`;

const StyledIconButton = styled(IconButton)`
  font-size: 20px;
`;

const MenuContainer = styled.div`
  position: relative;
  left: 15px;
  &:hover {
    background-color: rgba(0, 0, 0, 0.04);
    border-radius: 50%;
  }
  z-index: 1;
`;

const StyledMenuButton = styled(MenuButton).attrs({
  a11yLabel: <TranslatedText stringId="encounter.actions.label" fallback="Encounter actions" />,
})`
  .MuiIconButton-root {
    &:hover {
      background-color: transparent;
    }
  }
`;

const EncounterHistoryHeading = styled(Heading4)`
  align-self: flex-end;
  white-space: nowrap;
  padding-right: 25px;
`;

const getDate = ({ startDate, endDate, encounterType, plannedAdmissionDate }) => {
  const hasBarColor =
    encounterType === ENCOUNTER_TYPES.PRE_ADMISSION || Boolean(getPatientStatus(encounterType));
  const color = hasBarColor ? getEncounterTypeColor(encounterType) : undefined;
  const isActivePreAdmission = encounterType === ENCOUNTER_TYPES.PRE_ADMISSION && !endDate;
  if (isActivePreAdmission) {
    return (
      <DateWrapper data-testid="datewrapper-5lb0">
        <div>
          <StatusIndicator $color={color} data-testid="statusindicator-c389" />
          <DateDisplay date={plannedAdmissionDate} data-testid="datedisplay-kvmn" />
        </div>
      </DateWrapper>
    );
  }
  return (
    <DateWrapper data-testid="datewrapper-5lb0">
      <div>
        <StatusIndicator $color={color} data-testid="statusindicator-c389" />
        <DateDisplay date={startDate} data-testid="datedisplay-kvmn" />
        &nbsp;&ndash;{' '}
        {endDate ? (
          <DateDisplay date={endDate} data-testid="datedisplay-k7rd" />
        ) : (
          <TranslatedText stringId="general.date.current" fallback="Current" />
        )}
      </div>
    </DateWrapper>
  );
};
const getType = ({ encounterType, endDate }) =>
  encounterType === ENCOUNTER_TYPES.PRE_ADMISSION && endDate ? (
    <TranslatedText
      stringId="encounter.history.preAdmissionCancelled"
      fallback="Pre-admission (cancelled)"
    />
  ) : (
    <TranslatedEnum enumValues={ENCOUNTER_TYPE_LABELS} value={encounterType} />
  );
const getReasonForEncounter = ({ reasonForEncounter }) => (
  <ReasonForEncounterWrapper data-testid="reasonforencounterwrapper-7vsk">
    {reasonForEncounter}
  </ReasonForEncounterWrapper>
);
const getFacility = ({ facilityName, facilityId }) => (
  <FacilityWrapper data-testid="facilitywrapper-s4m4">
    {facilityId ? (
      <TranslatedReferenceData category="facility" fallback={facilityName} value={facilityId} />
    ) : (
      { facilityName }
    )}
  </FacilityWrapper>
);

const getClinician = ({ dischargingClinicianName }) => (
  <FacilityWrapper data-testid="clinicianwrapper-8m5n">
    {dischargingClinicianName || (
      <TranslatedText stringId="general.fallback.notApplicable" fallback="N/A" casing="lower" />
    )}
  </FacilityWrapper>
);

const SyncWarning = styled.p`
  margin: 1rem;
`;

const SyncWarningBanner = ({ patient, onRefresh }) => {
  const syncState = useSyncState();
  const isSyncing = syncState.isPatientSyncing(patient.id);
  const [wasSyncing, setWasSyncing] = useState(isSyncing);

  if (isSyncing !== wasSyncing) {
    setWasSyncing(isSyncing);
    // refresh the table on a timeout so we aren't updating two components at once
    setTimeout(onRefresh, 100);
  }

  if (!isSyncing) return null;

  return (
    <SyncWarning data-testid="syncwarning-5go9">
      <TranslatedText
        stringId="patient.history.syncWarning"
        fallback="Patient is being synced, so records might not be fully updated."
      />
    </SyncWarning>
  );
};

export const PatientHistory = ({ patient, onItemClick, refreshCount: externalRefreshCount = 0 }) => {
  const { patientHistoryParameters } = usePatientSearchParameters();
  const [refreshCount, updateRefreshCount] = useRefreshCount();
  const queryClient = useQueryClient();
  const { ability } = useAuth();
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedEncounterData, setSelectedEncounterData] = useState(null);
  const translationContext = useTranslation();

  // Recording or reverting a death auto-discharges (or leaves) the active encounter on the server;
  // the table fetches from an endpoint, so refetch it when the patient's death status changes.
  const [prevDateOfDeath, setPrevDateOfDeath] = useState(patient.dateOfDeath);
  if (patient.dateOfDeath !== prevDateOfDeath) {
    setPrevDateOfDeath(patient.dateOfDeath);
    updateRefreshCount();
  }

  const actions = [
    {
      label: <TranslatedText stringId="general.action.delete" fallback="Delete" />,
      action: () => setModalOpen(true),
      permissionCheck: () => {
        return ability?.can('delete', 'Encounter');
      },
      wrapper: actionButton => <NoteModalActionBlocker>{actionButton}</NoteModalActionBlocker>,
    },
  ].filter(({ permissionCheck }) => {
    return permissionCheck ? permissionCheck() : true;
  });

  const columns = [
    {
      key: 'startDate',
      title: <TranslatedText stringId="general.date.label" fallback="Date" />,
      accessor: getDate,
    },
    {
      key: 'encounterType',
      title: <TranslatedText stringId="encounter.type.label" fallback="Type" />,
      accessor: getType,
    },
    {
      key: 'facilityName',
      title: <TranslatedText stringId="general.table.column.facilityName" fallback="Facility" />,
      accessor: getFacility,
      CellComponent: LimitedLinesCell,
    },
    {
      key: 'locationGroupName',
      title: <TranslatedText stringId="general.table.column.area" fallback="Area" />,
      accessor: props => (
        // Component will be detached from context if an inline function is passed to the accessor, so another provider wrapping is needed
        <TranslationContext.Provider value={translationContext} data-testid="provider-s1e7">
          <LocationGroupCell
            style={{ minWidth: 45 }}
            {...props}
            data-testid="locationgroupcell-loyq"
          />
        </TranslationContext.Provider>
      ),
      CellComponent: LimitedLinesCell,
    },
    {
      key: 'dischargingClinicianName',
      title: (
        <TranslatedText
          stringId="general.localisedField.clinician.label.short"
          fallback="Clinician"
        />
      ),
      accessor: getClinician,
      CellComponent: LimitedLinesCell,
    },
    {
      key: 'reasonForEncounter',
      title: (
        <TranslatedText
          stringId="encounter.reasonForEncounter.label"
          fallback="Reason for encounter"
        />
      ),
      accessor: getReasonForEncounter,
      sortable: false,
      CellComponent: LimitedLinesCell,
    },
  ];

  // Only include actions column when there is at least one action
  if (actions.length > 0) {
    columns.push({
      key: 'actions',
      title: (
        <VisuallyHidden>
          <TranslatedText stringId="general.actions.label" fallback="Actions" />
        </VisuallyHidden>
      ),
      sortable: false,
      dontCallRowInput: true,
      CellComponent: ({ data }) => (
        <MenuContainer
          className="menu-container"
          onMouseEnter={() => setSelectedEncounterData(data)}
          data-testid="menucontainer-ox22"
        >
          <StyledMenuButton actions={actions} data-testid="styledmenubutton-rtq7" />
        </MenuContainer>
      ),
    });
  }

  const canReadEncounter = ability.can('read', 'Encounter');

  if (!patient.markedForSync) {
    if (!ability.can('create', 'SyncPatient')) {
      return <PatientNotMarkedForSync />;
    }
    return <MarkPatientForSync patient={patient} data-testid="markpatientforsync-t5tf" />;
  }

  return (
    <>
      <SyncWarningBanner
        patient={patient}
        onRefresh={updateRefreshCount}
        data-testid="syncwarningbanner-hi4l"
      />
      <StyledTable
        fetchOptions={patientHistoryParameters}
        columns={columns}
        onRowClick={canReadEncounter ? row => onItemClick(row.id) : null}
        noDataMessage={
          <Box mx="auto" p="40px" data-testid="box-t8fy">
            <TranslatedText
              stringId="patient.history.table.noDataMessage"
              fallback="No encounter records to display"
            />
          </Box>
        }
        endpoint={route('patient/:patientId/encounters', { patientId: patient.id })}
        initialSort={{ orderBy: 'startDate', order: 'desc' }}
        refreshCount={refreshCount + externalRefreshCount}
        TableHeader={
          <Box display="flex" alignItems="center" justifyContent="space-between">
            <EncounterHistoryHeading data-testid="heading4-ssa1">
              <TranslatedText
                stringId="patient.history.table.encounterHistory"
                fallback="Encounter history"
              />
            </EncounterHistoryHeading>
            <PatientHistorySearch />
          </Box>
        }
        ExportButton={props => (
          <ThemedTooltip
            title={
              <TranslatedText
                stringId="general.action.export"
                fallback="Export"
                data-testid="translatedtext-nap8"
              />
            }
            data-testid="themedtooltip-0jfc"
          >
            <StyledIconButton
              size="small"
              variant="outlined"
              {...props}
              data-testid="stylediconbutton-bjog"
            >
              <GetAppIcon data-testid="getappicon-ccvs" />
            </StyledIconButton>
          </ThemedTooltip>
        )}
        data-testid="styledtable-6fdu"
      />
      <DeleteEncounterModal
        open={modalOpen}
        encounterToDelete={selectedEncounterData}
        patient={patient}
        onClose={() => {
          setModalOpen(false);
          queryClient.invalidateQueries(['patientCurrentEncounter', patient.id]);
          updateRefreshCount();
        }}
        data-testid="deleteencountermodal-0psi"
      />
    </>
  );
};
