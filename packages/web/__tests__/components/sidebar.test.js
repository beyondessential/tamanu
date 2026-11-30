import { describe, expect, afterEach, it, vi } from 'vitest';
import { useFacilitySidebar } from '../../app/components/Sidebar/index.js';
import { useSettings } from '../../app/contexts/Settings.jsx';
import { useAuth } from '@tamanu/ui-components';

const defaultSettings = {
  dashboard: {
    hidden: false,
    sortPriority: 0,
  },
  patients: {
    hidden: false,
    sortPriority: -1000,
    patientsAll: {
      hidden: false,
      sortPriority: 0,
    },
    patientsInpatients: {
      hidden: false,
      sortPriority: 0,
    },
    patientsEmergency: {
      hidden: false,
      sortPriority: 0,
    },
    patientsOutpatients: {
      hidden: false,
      sortPriority: 0,
    },
  },
  scheduling: {
    hidden: false,
    sortPriority: 0,
    schedulingCalendar: {
      hidden: false,
      sortPriority: 0,
    },
  },
  medication: {
    hidden: false,
    sortPriority: 0,
    medicationRequests: {
      hidden: false,
      sortPriority: 0,
    },
  },
  imaging: {
    hidden: false,
    sortPriority: 0,
    imagingActive: {
      hidden: false,
      sortPriority: 0,
    },
    imagingCompleted: {
      hidden: false,
      sortPriority: 0,
    },
  },
  labs: {
    hidden: false,
    sortPriority: 0,
    labsRequests: {
      hidden: false,
      sortPriority: 0,
    },
    labsPublished: {
      hidden: false,
      sortPriority: 0,
    },
  },
  immunisations: {
    hidden: false,
    sortPriority: 0,
    immunisationsAll: {
      hidden: false,
      sortPriority: 0,
    },
  },
  programRegistry: {
    hidden: false,
    sortPriority: 0,
  },
};

vi.mock('../../app/contexts/Settings');
vi.mock('@tamanu/ui-components', async importOriginal => {
  const actual = await importOriginal();
  return {
    ...actual,
    useAuth: vi.fn(),
  };
});

// features.preAdmission is a boolean, off unless a test turns it on
const settingsMock = settings => ({
  getSetting: key =>
    key === 'features.preAdmission' ? false : { ...defaultSettings, ...settings },
});

const authMock = {
  ability: {
    can: () => true,
  },
};

describe('useFacilitySidebar', () => {
  afterEach(() => {
    vi.resetAllMocks();
  });

  it('should display the correct items', () => {
    vi.mocked(useSettings).mockReturnValue(settingsMock());
    vi.mocked(useAuth).mockReturnValue(authMock);
    const items = useFacilitySidebar();
    expect(items.length).toBe(9);
    expect(items[0].key).toBe('patients');
    expect(items[0].children.length).toBe(4);
  });

  it('should hide top level items', () => {
    vi.mocked(useSettings).mockReturnValue(settingsMock({ patients: { hidden: true } }));
    vi.mocked(useAuth).mockReturnValue(authMock);
    const items = useFacilitySidebar();
    expect(items.length).toBe(8);
  });

  it('should hide secondary level items', () => {
    vi.mocked(useSettings).mockReturnValue(
      settingsMock({ patients: { patientsEmergency: { hidden: true } } }),
    );
    vi.mocked(useAuth).mockReturnValue(authMock);
    const items = useFacilitySidebar();
    expect(items[1].children.length).toBe(3);
  });

  it('should sort top level items', () => {
    vi.mocked(useSettings).mockReturnValue(settingsMock({ patients: { sortPriority: 10 } }));
    vi.mocked(useAuth).mockReturnValue(authMock);
    const items = useFacilitySidebar();
    expect(items.map(item => item.key)).toStrictEqual([
      'dashboard',
      'scheduling',
      'medication',
      'imaging',
      'labs',
      'immunisations',
      'programRegistry',
      'patients',
      'facilityAdmin',
    ]);
  });

  it('should sort secondary level items', () => {
    vi.mocked(useSettings).mockReturnValue(
      settingsMock({
        patients: {
          patientsAll: {
            sortPriority: 3,
          },
          patientsInpatients: {
            sortPriority: 2,
          },
          patientsEmergency: {
            sortPriority: 1,
          },
          patientsOutpatients: {
            sortPriority: -1,
          },
        },
      }),
    );
    vi.mocked(useAuth).mockReturnValue(authMock);
    const items = useFacilitySidebar();
    expect(items[1].children.map(item => item.key)).toStrictEqual([
      'patientsOutpatients',
      'patientsEmergency',
      'patientsInpatients',
      'patientsAll',
    ]);
  });

  it('leaves out a group the account can use none of, without a sidebar config', () => {
    vi.mocked(useSettings).mockReturnValue({ getSetting: () => undefined });
    vi.mocked(useAuth).mockReturnValue({
      ability: { can: (action, subject) => !String(subject).startsWith('Medication') },
    });
    const keys = useFacilitySidebar().map(item => item.key);
    expect(keys).toContain('patients');
    expect(keys).not.toContain('medication');
  });

  describe('self check-in kiosk', () => {
    const settingsWithKiosk = isKioskEnabled => ({
      getSetting: key => (key === 'kiosk.enabled' ? isKioskEnabled : defaultSettings),
    });
    const useFacilityAdminItem = () =>
      useFacilitySidebar().find(item => item.key === 'facilityAdmin');

    it('offers the kiosk under facility admin, in a new tab, where it is turned on', () => {
      vi.mocked(useSettings).mockReturnValue(settingsWithKiosk(true));
      vi.mocked(useAuth).mockReturnValue(authMock);
      const kiosk = useFacilityAdminItem().children.find(child => child.key === 'kiosk');
      expect(kiosk).toMatchObject({ path: '/kiosk', opensInNewTab: true });
    });

    it('leaves the kiosk out where it is turned off', () => {
      vi.mocked(useSettings).mockReturnValue(settingsWithKiosk(false));
      vi.mocked(useAuth).mockReturnValue(authMock);
      expect(useFacilityAdminItem().children.map(child => child.key)).not.toContain('kiosk');
    });

    it('leaves the kiosk out for an account without permission to run it', () => {
      vi.mocked(useSettings).mockReturnValue(settingsWithKiosk(true));
      vi.mocked(useAuth).mockReturnValue({
        ability: { can: (action, subject) => !(action === 'run' && subject === 'Kiosk') },
      });
      expect(useFacilityAdminItem().children.map(child => child.key)).not.toContain('kiosk');
    });
  });

  describe('pre-admissions', () => {
    const settingsWithPreAdmission = isEnabled => ({
      getSetting: key => (key === 'features.preAdmission' ? isEnabled : defaultSettings),
    });
    const usePatientChildKeys = () =>
      useFacilitySidebar()
        .find(item => item.key === 'patients')
        .children.map(child => child.key);

    it('offers pre-admissions after outpatients where the feature is on', () => {
      vi.mocked(useSettings).mockReturnValue(settingsWithPreAdmission(true));
      vi.mocked(useAuth).mockReturnValue(authMock);
      const keys = usePatientChildKeys();
      expect(keys.indexOf('patientsPreAdmissions')).toBe(keys.indexOf('patientsOutpatients') + 1);
    });

    it('leaves pre-admissions out where the feature is off', () => {
      vi.mocked(useSettings).mockReturnValue(settingsWithPreAdmission(false));
      vi.mocked(useAuth).mockReturnValue(authMock);
      expect(usePatientChildKeys()).not.toContain('patientsPreAdmissions');
    });
  });
});
