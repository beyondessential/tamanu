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
  queryKey: ['settings', 'global'],
  queryFn: (): Promise<PortalSettings> => api.get('settings'),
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
