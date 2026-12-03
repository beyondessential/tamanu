import * as React from 'react';
import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { replaceStringVariables } from '@tamanu/shared/utils/translation';

import { renderElementWithTranslatedText } from '../../helpers';

const settings = vi.hoisted(() => ({ isPatientPortalOn: true }));

vi.mock('../../../app/contexts/Auth', () => ({ useAuth: () => ({ facilityId: 'facility-1' }) }));

vi.mock('../../../app/contexts/Settings', () => ({
  useSettings: () => ({
    getSetting: path => (path === 'features.patientPortal' ? settings.isPatientPortalOn : undefined),
  }),
}));

vi.mock('../../../app/contexts/PatientSearch', async importOriginal => ({
  ...(await importOriginal()),
  usePatientSearch: () => ({ searchParameters: {}, setSearchParameters: vi.fn() }),
}));

vi.mock('../../../app/components', async importOriginal => ({
  ...(await importOriginal()),
  PreAdmissionSearchBar: () => null,
  TopBar: () => null,
  // Renders each column's title and the cell the column's accessor gives for sample rows
  SearchTableWithPermissionCheck: ({ columns }) => {
    const rows = [{ hasOutstandingPortalForms: true }, { hasOutstandingPortalForms: false }];
    return (
      <table>
        <thead>
          <tr>
            {columns.map(column => (
              <th key={column.key}>{column.title}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index}>
              {columns
                .filter(column => column.key === 'hasOutstandingPortalForms')
                .map(column => (
                  <td key={column.key}>{column.accessor(row)}</td>
                ))}
            </tr>
          ))}
        </tbody>
      </table>
    );
  },
}));

vi.mock('../../../app/components/RecentlyViewedPatientsList', () => ({
  RecentlyViewedPatientsList: () => null,
}));

vi.mock('../../../app/views/patients/components', () => ({ NewPatientModal: () => null }));

vi.mock('../../../app/utils/usePatientNavigation', () => ({
  usePatientNavigation: () => ({ navigateToPatient: vi.fn() }),
}));

import { PreAdmissionsView } from '../../../app/views/patients/PatientListingView';

const translationContext = {
  getTranslation: (_stringId, fallback, options) => replaceStringVariables(fallback, options),
  updateStoredLanguage: () => {},
  storedLanguage: 'en',
  translations: {},
};

const renderView = () =>
  renderElementWithTranslatedText(<PreAdmissionsView />, undefined, translationContext);

describe('PreAdmissionsView', () => {
  beforeEach(() => {
    settings.isPatientPortalOn = true;
  });

  it('adds the Outstanding portal forms column last, showing Yes and No from the row', () => {
    renderView();

    const headings = screen.getAllByRole('columnheader').map(heading => heading.textContent);
    expect(headings.at(-1)).toBe('Outstanding portal forms');
    expect(headings.at(-2)).toBe('Clinician');
    expect(screen.getAllByRole('cell').map(cell => cell.textContent)).toEqual(['Yes', 'No']);
  });

  it('leaves the column out when the patient portal is off', () => {
    settings.isPatientPortalOn = false;
    renderView();

    expect(screen.queryByText('Outstanding portal forms')).toBeNull();
    expect(screen.getAllByRole('columnheader').at(-1).textContent).toBe('Clinician');
  });
});
