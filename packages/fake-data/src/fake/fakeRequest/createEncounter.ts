import { z } from 'zod';
import { ENCOUNTER_TYPES } from '@tamanu/constants';
import { baseEncounterSchema } from '@tamanu/shared/schemas/facility/requests/createEncounter.schema';
import { datetimeCustomValidation } from '@tamanu/utils/dateTime';
import { foreignKey } from '@tamanu/shared/schemas/types';
import { createFakeSchemaFactory } from '../utils/schemaFaker.js';
import { keysFor } from '../utils/types.js';

// A pre-admission has its own shape (a planned admission date and no location), so fake requests
// are always an ordinary encounter type, with the start date and location every one of them needs
const fakeableEncounterSchema = baseEncounterSchema.extend({
  encounterType: z.enum(
    Object.values(ENCOUNTER_TYPES).filter(type => type !== ENCOUNTER_TYPES.PRE_ADMISSION),
  ),
  startDate: datetimeCustomValidation,
  locationId: foreignKey,
});

type Schema = z.infer<typeof fakeableEncounterSchema>;

const requiredKeys = keysFor<Schema>()('patientId', 'examinerId', 'locationId', 'departmentId');

const excludedFields = keysFor<Schema>()('dietIds', 'plannedAdmissionDate');

export const fakeCreateEncounterRequestBody = createFakeSchemaFactory(
  fakeableEncounterSchema,
  requiredKeys,
  excludedFields,
);
