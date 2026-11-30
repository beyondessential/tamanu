import { useQuery } from '@tanstack/react-query';
import {
  getPatientDetailFieldSettings,
  type PatientDetailFieldSetting,
} from '@tamanu/shared/schemas/patientPortal';
import { useApi } from '../useApi';

export type FieldSetting = PatientDetailFieldSetting;

export interface PortalSettings {
  fields?: Record<string, { hidden?: boolean; requiredPatientData?: boolean }>;
  features?: { enablePatientInsurer?: boolean };
  telemetry?: { enabled?: boolean };
}

export const portalSettingsQueryOptions = (api: ReturnType<typeof useApi>) => ({
  // Keyed by the sign-in, so a session only ever sees settings it loaded itself: browser
  // telemetry must not be turned on by what an earlier session in this tab read.
  queryKey: ['settings', 'global', api.signInId],
  queryFn: (): Promise<PortalSettings> => api.get('settings'),
  staleTime: 5 * 60 * 1000,
});

/** The deployment's settings that apply everywhere in the portal, like which fields it uses. */
export const usePortalSettingsQuery = () => {
  const api = useApi();
  return useQuery<PortalSettings, Error, { fields: Record<string, FieldSetting> }>({
    ...portalSettingsQueryOptions(api),
    select: ({ fields = {}, features }) => ({
      fields: getPatientDetailFieldSettings(fields, Boolean(features?.enablePatientInsurer)),
    }),
  });
};
