import React from 'react';
import { DateField, Field, TranslatedText } from '@tamanu/ui-components';
import { CustomisableSearchBarWithPermissionCheck } from './CustomisableSearchBar';
import { AutocompleteField, LocalisedField, QRCodeSearchField, SearchField } from '../Field';
import { useSuggester } from '../../api';
import { useAdvancedFields } from './useAdvancedFields';

const ADVANCED_FIELDS = ['departmentId', 'clinicianId'];

export const PreAdmissionSearchBar = React.memo(({ onSearch, searchParameters }) => {
  const departmentSuggester = useSuggester('department', {
    baseQueryParameters: { filterByFacility: true },
  });
  const practitionerSuggester = useSuggester('practitioner');
  const { showAdvancedFields, setShowAdvancedFields } = useAdvancedFields(
    ADVANCED_FIELDS,
    searchParameters,
  );

  return (
    <CustomisableSearchBarWithPermissionCheck
      verb="list"
      noun="Patient"
      showExpandButton
      title="Search for Patients"
      onSearch={onSearch}
      isExpanded={showAdvancedFields}
      setIsExpanded={setShowAdvancedFields}
      initialValues={searchParameters}
      hiddenFields={
        <>
          <LocalisedField
            name="departmentId"
            label={
              <TranslatedText
                stringId="general.localisedField.departmentId.label"
                fallback="Department"
              />
            }
            size="small"
            component={AutocompleteField}
            suggester={departmentSuggester}
          />
          <LocalisedField
            name="clinicianId"
            label={
              <TranslatedText
                stringId="general.localisedField.clinicianId.label"
                fallback="Clinician"
              />
            }
            component={AutocompleteField}
            size="small"
            suggester={practitionerSuggester}
          />
        </>
      }
    >
      <LocalisedField
        component={QRCodeSearchField}
        name="displayId"
        label={
          <TranslatedText
            stringId="general.localisedField.displayId.label.short"
            fallback="NHN"
          />
        }
      />
      <LocalisedField
        name="firstName"
        label={
          <TranslatedText stringId="general.localisedField.firstName.label" fallback="First name" />
        }
        component={SearchField}
      />
      <LocalisedField
        name="lastName"
        label={
          <TranslatedText stringId="general.localisedField.lastName.label" fallback="Last name" />
        }
        component={SearchField}
      />
      <Field
        name="plannedAdmissionDate"
        component={DateField}
        label={
          <TranslatedText
            stringId="encounter.plannedAdmissionDate.label"
            fallback="Planned admission date"
          />
        }
      />
    </CustomisableSearchBarWithPermissionCheck>
  );
});
