import { z } from 'zod';
import { ENCOUNTER_TYPES } from '@tamanu/constants';
import { foreignKey, stringWithMaxLength } from '@tamanu/shared/schemas/types';
import { datetimeCustomValidation, dateCustomValidation } from '@tamanu/utils/dateTime';

// Unrefined, so request fakers can derive from it; real requests are validated with the refined
// createEncounterSchema below
export const baseEncounterSchema = z.object({
  // Required fields for encounter creation
  encounterType: z.enum(ENCOUNTER_TYPES),
  patientId: foreignKey,
  examinerId: foreignKey,
  departmentId: foreignKey,

  // Required for every type except a pre-admission, which the server starts now in its facility's
  // placeholder location
  startDate: datetimeCustomValidation.optional(),
  locationId: foreignKey.optional(),

  // Optional fields
  endDate: datetimeCustomValidation.optional(),
  estimatedEndDate: dateCustomValidation.optional(),
  plannedAdmissionDate: dateCustomValidation.optional(),
  reasonForEncounter: stringWithMaxLength.optional(),
  deviceId: stringWithMaxLength.optional(),
  plannedLocationStartTime: datetimeCustomValidation.optional(),
  plannedLocationId: foreignKey.optional(),
  patientBillingTypeId: foreignKey.optional(),
  referralSourceId: foreignKey.optional(),
  referralId: foreignKey.optional(),
  dietIds: foreignKey.array().optional(),
});

export const createEncounterSchema = baseEncounterSchema.superRefine((data, context) => {
  const requireField = (path: string) =>
    context.addIssue({ code: 'custom', path: [path], message: 'Required' });
  const forbidField = (path: string, message: string) =>
    context.addIssue({ code: 'custom', path: [path], message });

  if (data.encounterType === ENCOUNTER_TYPES.PRE_ADMISSION) {
    if (!data.plannedAdmissionDate) requireField('plannedAdmissionDate');
    for (const field of ['locationId', 'plannedLocationId', 'endDate'] as const) {
      if (data[field] !== undefined) {
        forbidField(field, 'Not allowed for a pre-admission');
      }
    }
    return;
  }

  if (!data.startDate) requireField('startDate');
  if (!data.locationId) requireField('locationId');
  if (data.plannedAdmissionDate !== undefined) {
    forbidField('plannedAdmissionDate', 'Only allowed for a pre-admission');
  }
});

// A refined schema has no .partial(), so updates derive from the base
export const updateEncounterSchema = baseEncounterSchema.partial().omit({
  encounterType: true,
});
