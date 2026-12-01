import asyncHandler from 'express-async-handler';
import { Op, Transaction, literal } from 'sequelize';
import { subject } from '@casl/ability';
import { NotFoundError, InvalidParameterError, InvalidOperationError } from '@tamanu/errors';
import {
  dateCustomValidation,
  getCurrentDateTimeString,
  getDayBoundaries,
} from '@tamanu/utils/dateTime';
import { toPrimaryDateTimeString } from '@tamanu/shared/utils/primaryDateTime';
import { getPrimaryTimeZone } from '@tamanu/shared/utils/timeZoneCheck';
import {
  LAB_REQUEST_STATUSES,
  DOCUMENT_SIZE_LIMIT,
  NOTE_RECORD_TYPES,
  VITALS_DATA_ELEMENT_IDS,
  CHARTING_DATA_ELEMENT_IDS,
  IMAGING_REQUEST_STATUS_TYPES,
  TASK_STATUSES,
  SURVEY_TYPES,
  DASHBOARD_ONLY_TASK_TYPES,
  DIAGNOSIS_CERTAINTY,
  DRUG_LIMIT_FIELDS,
  ENCOUNTER_TYPES,
  getPreAdmissionLocationId,
  isPreAdmissionLocationId,
} from '@tamanu/constants';
import {
  simpleGet,
  simpleGetList,
  permissionCheckingRouter,
  runPaginatedQuery,
  paginatedGetList,
  softDeletionCheckingRouter,
} from '@tamanu/shared/utils/crudHelpers';
import { add, sub } from 'date-fns';
import { z } from 'zod';
import {
  deleteChartInstance,
  fetchAnswersWithHistory,
  fetchGraphData,
  fetchChartInstances,
} from '../../routeHandlers/charts';
import { keyBy } from 'es-toolkit/compat';
import { stringWithMaxLength } from '@tamanu/shared/schemas/types';
import { createEncounterSchema } from '@tamanu/shared/schemas/facility/requests/createEncounter.schema';
import { uploadAttachment } from '../../utils/uploadAttachment';
import { createDocumentMetadata } from '../../utils/createDocumentMetadata';
import { noteChangelogsHandler, noteListHandler } from '../../routeHandlers';
import { createPatientLetter } from '../../routeHandlers/createPatientLetter';
import { getLabRequestList } from '../../routeHandlers/labs';
import {
  deleteDocumentMetadata,
  deleteEncounter,
  deleteSurveyResponse,
} from '../../routeHandlers/deleteModel';
import { getPermittedSurveyIds } from '../../utils/getPermittedSurveyIds';
import {
  checkPharmacyOrderPermission,
  checkSensitiveMedicationPermission,
  createPharmacyOrder,
  getDisplayedPharmacyRequest,
} from '../../utils/medication';
import { validate } from '../../utils/validate';
import { DISCHARGE_MEDICATIONS_SCHEMA } from './medicationValidationSchema';
import { invoiceForResponse } from './invoice/invoiceForResponse';
import {
  discardDischargeDraft,
  getDischargeDraft,
  saveDischargeDraft,
} from './encounterDischargeDraft';
import {
  getDischargeSyndromicSurveillanceSurvey,
  getEncounterSyndromicSurveillance,
  submitDischargeSyndromicSurveillance,
  submitEncounterSyndromicSurveillance,
} from './encounterSyndromicSurveillance';

export const encounter = softDeletionCheckingRouter('Encounter');

// Web forms send '' or null for an optional field left blank, which means "not given"
const withoutBlankValues = data =>
  Object.fromEntries(
    Object.entries(data).filter(
      ([, value]) => value !== null && value !== undefined && value !== '',
    ),
  );

const cancelPreAdmissionSchema = z.object({
  reasonForCancellation: stringWithMaxLength.trim().optional(),
});

// The refinements on createEncounterSchema are only enforced for what a pre-admission needs: the
// other types keep the lenient validation they have always had. dietIds arrives as a JSON string
// here, which the schema's array type would reject.
const validateCreateBody = data => {
  const { dietIds, ...rest } = data;
  const needsStrictValidation =
    data.encounterType === ENCOUNTER_TYPES.PRE_ADMISSION || data.plannedAdmissionDate !== undefined;
  if (!needsStrictValidation) return validate(createEncounterSchema, data);

  const isPreAdmission = data.encounterType === ENCOUNTER_TYPES.PRE_ADMISSION;
  const result = createEncounterSchema.safeParse(isPreAdmission ? withoutBlankValues(rest) : rest);
  if (!result.success) throw new InvalidParameterError(z.prettifyError(result.error));
  return { ...result.data, dietIds };
};

// A pre-admission is created, edited, admitted or cancelled, and nothing else. It sits in its
// facility's placeholder location until it is admitted into a real one.
const assertEncounterUpdateAllowed = (encounterObject, body) => {
  const { encounterType, locationId, plannedLocationId, endDate, discharge, plannedAdmissionDate } =
    body;
  const isPreAdmission = encounterObject.encounterType === ENCOUNTER_TYPES.PRE_ADMISSION;
  const isActivePreAdmission = isPreAdmission && !encounterObject.endDate;

  if (isPreAdmission && !isActivePreAdmission) {
    throw new InvalidOperationError('A cancelled pre-admission is closed and cannot be changed');
  }

  if (!isActivePreAdmission) {
    if (encounterType === ENCOUNTER_TYPES.PRE_ADMISSION) {
      throw new InvalidOperationError('An encounter cannot be changed to a pre-admission');
    }
    if (isPreAdmissionLocationId(locationId) || isPreAdmissionLocationId(plannedLocationId)) {
      throw new InvalidOperationError('Only a pre-admission can be in the pre-admission location');
    }
    return;
  }

  if (endDate != null || discharge != null) {
    throw new InvalidOperationError(
      'A pre-admission cannot be discharged. It must be admitted or cancelled.',
    );
  }
  if (
    plannedAdmissionDate !== undefined &&
    !dateCustomValidation.safeParse(plannedAdmissionDate).success
  ) {
    throw new InvalidParameterError('Planned admission date must be a date (YYYY-MM-DD).');
  }

  const isChangingType = encounterType != null && encounterType !== ENCOUNTER_TYPES.PRE_ADMISSION;
  if (!isChangingType) {
    if (locationId != null || plannedLocationId != null) {
      throw new InvalidOperationError('The location of a pre-admission cannot be changed');
    }
    return;
  }

  if (encounterType !== ENCOUNTER_TYPES.ADMISSION) {
    throw new InvalidOperationError('A pre-admission can only be changed to an admission');
  }
  if (plannedLocationId != null) {
    throw new InvalidOperationError('A pre-admission cannot be admitted with a planned move');
  }
  if (!locationId || isPreAdmissionLocationId(locationId)) {
    throw new InvalidOperationError('Admitting a pre-admission needs a location to admit into');
  }
};

encounter.get('/:id', simpleGet('Encounter', { auditAccess: true }));
encounter.post(
  '/',
  asyncHandler(async (req, res) => {
    const {
      models,
      body: { facilityId, ...data },
      user,
    } = req;
    req.checkPermission('create', 'Encounter');

    const validatedBody = validateCreateBody(data);
    const { referralId, ...encounterData } = validatedBody;

    if (
      validatedBody.encounterType !== ENCOUNTER_TYPES.PRE_ADMISSION &&
      (isPreAdmissionLocationId(validatedBody.locationId) ||
        isPreAdmissionLocationId(validatedBody.plannedLocationId))
    ) {
      throw new InvalidOperationError('Only a pre-admission can be in the pre-admission location');
    }

    // req.settings is a plain object keyed by facility id, plus the server-wide `global` reader.
    // Other types have always been created without a facility, but not with one foreign to this
    // server (or a key such as __proto__, which would resolve to something that is not a reader).
    const isFacilityOfThisServer =
      Object.hasOwn(req.settings, facilityId) && facilityId !== 'global';
    const isFacilityRequired =
      validatedBody.encounterType === ENCOUNTER_TYPES.PRE_ADMISSION || facilityId != null;
    if (isFacilityRequired && !isFacilityOfThisServer) {
      throw new InvalidParameterError('A facility of this server is required');
    }
    const facilitySettings = isFacilityOfThisServer ? req.settings[facilityId] : undefined;

    if (validatedBody.encounterType === ENCOUNTER_TYPES.PRE_ADMISSION) {
      const isPreAdmissionEnabled = await facilitySettings.get('features.preAdmission');
      if (!isPreAdmissionEnabled) {
        throw new InvalidOperationError('Pre-admission is not enabled at this facility');
      }
      const placeholderLocation = await models.Location.findByPk(
        getPreAdmissionLocationId(facilityId),
      );
      if (!placeholderLocation) {
        throw new InvalidOperationError('Pre-admission is not yet available at this facility');
      }
      encounterData.locationId = placeholderLocation.id;
      encounterData.startDate = getCurrentDateTimeString();
    }

    // Linking a referral mutates it, so gate it on the Referral write permission up front.
    if (referralId) {
      req.checkPermission('write', 'Referral');
    }

    if (!validatedBody.endDate) {
      const existingOpenEncounterCount = await models.Encounter.count({
        where: {
          patientId: validatedBody.patientId,
          endDate: null,
          deletedAt: null,
        },
      });

      if (existingOpenEncounterCount > 0) {
        throw new InvalidOperationError(
          'This patient already has an active encounter. The active encounter must be discharged before a new active encounter can be created.',
        );
      }
    }

    let encounterObject;
    await req.db.transaction(async () => {
      encounterObject = await models.Encounter.create({ ...encounterData, actorId: user.id });

      const invoice = await models.Invoice.automaticallyCreateForEncounter(
        encounterObject.id,
        encounterObject.encounterType,
        encounterObject.startDate,
        facilitySettings,
      );
      if (invoice) {
        await models.Invoice.addEncounterFee(
          encounterObject,
          facilitySettings,
          getPrimaryTimeZone(),
        );
        // Charge the admission night immediately; the nightly BedFeeCharger accrues later nights.
        // The bed fee belongs to the bed's facility (its timezone, overnight-check time and rate),
        // which may differ from the encounter's — so resolve settings from the location, matching
        // the charger and the PUT recompute below.
        const location = await models.Location.findByPk(encounterObject.locationId, {
          attributes: ['facilityId'],
        });
        const locationFacilitySettings = location && req.settings[location.facilityId];
        if (locationFacilitySettings) {
          await models.Invoice.recalculateBedFee(
            encounterObject,
            locationFacilitySettings,
            getPrimaryTimeZone(),
          );
        }
      }

      if (data.dietIds) {
        const dietIds = JSON.parse(data.dietIds);
        await encounterObject.addDiets(dietIds);
      }

      // Link the originating referral (e.g. admitting a patient from a referral) to this encounter
      // via its completing encounter.
      if (referralId) {
        const referral = await models.Referral.findByPk(referralId, {
          include: [
            { model: models.Encounter, as: 'initiatingEncounter', attributes: ['patientId'] },
          ],
        });
        if (!referral) {
          throw new NotFoundError(`Referral with id ${referralId} not found`);
        }
        // Guard against re-linking a referral belonging to a different patient.
        if (referral.initiatingEncounter?.patientId !== encounterObject.patientId) {
          throw new InvalidOperationError('Referral does not belong to this patient');
        }
        await referral.update({ completingEncounterId: encounterObject.id });
      }
    });

    res.send(encounterObject);
  }),
);

encounter.put(
  '/:id',
  asyncHandler(async (req, res) => {
    const { db, models, user, params } = req;
    const { id } = params;
    req.checkPermission('read', 'Encounter');
    const existingEncounter = await models.Encounter.findByPk(id);
    if (!existingEncounter) throw new NotFoundError();
    req.checkPermission('write', existingEncounter);

    const encounterObject = await db.transaction(async () => {
      // Re-read under a row lock, so the guard sees what a concurrent cancel has committed.
      // NO KEY UPDATE, as a plain UPDATE takes, so inserting child rows is not blocked
      const lockedEncounter = await models.Encounter.findByPk(id, {
        lock: Transaction.LOCK.NO_KEY_UPDATE,
      });
      if (!lockedEncounter) throw new NotFoundError();
      assertEncounterUpdateAllowed(lockedEncounter, req.body);
      let systemNote;

      if (req.body.discharge) {
        req.checkPermission('write', 'Discharge');
        if (!req.body.discharge.dischargerId) {
          // Only automatic discharges can have a null discharger ID
          throw new InvalidParameterError('A discharge must have a discharger.');
        }
        const discharger = await models.User.findByPk(req.body.discharge.dischargerId);
        if (!discharger) {
          throw new InvalidParameterError(
            `Discharger with id ${req.body.discharge.dischargerId} not found.`,
          );
        }
        systemNote = `Patient discharged by ${discharger.displayName}.`;

        const prescriptions = DISCHARGE_MEDICATIONS_SCHEMA.parse(req.body.medications ?? {});
        const pharmacyOrderLines = [];
        for (const [prescriptionId, prescriptionValues] of Object.entries(prescriptions)) {
          const { quantity, repeats, sendToPharmacy } = prescriptionValues;
          const prescription = await models.Prescription.findByPk(prescriptionId, {
            include: [
              {
                model: models.EncounterPrescription,
                as: 'encounterPrescription',
                attributes: ['encounterId'],
                required: false,
              },
              {
                model: models.PatientOngoingPrescription,
                as: 'patientOngoingPrescription',
                attributes: ['patientId'],
                required: false,
              },
            ],
          });

          if (!prescription || prescription.discontinued) continue;

          await prescription.update({ quantity, repeats });
          await models.EncounterPrescription.update(
            { isSelectedForDischarge: true },
            { where: { encounterId: id, prescriptionId: prescription.id } },
          );

          const isEncounterPrescription = prescription.encounterPrescription?.encounterId === id;
          if (sendToPharmacy) {
            pharmacyOrderLines.push({
              prescriptionId: prescription.id,
              quantity,
              repeats,
              medicationId: prescription.medicationId,
              // Lines taken from the patient's other ongoing medications point back at the ongoing
              // prescription as well, so its last-sent date resolves from the patient view too.
              ongoingPrescriptionId: isEncounterPrescription ? null : prescription.id,
            });
          }

          // If the medication is ongoing and not already in the patient's ongoing medications, we need to add it to the patient's ongoing medications
          if (prescription.isOngoing && isEncounterPrescription) {
            const existingPatientOngoingPrescription =
              await models.PatientOngoingPrescription.findPatientOngoingPrescriptionWithSameDetails(
                lockedEncounter.patientId,
                prescription,
              );

            if (existingPatientOngoingPrescription) continue;
            await models.PatientOngoingPrescription.create({
              patientId: lockedEncounter.patientId,
              prescriptionId: prescription.id,
            });
          }
        }

        // Placed inside the discharge transaction so a patient is never discharged with the order
        // half-written, nor an order left behind by a discharge that failed.
        if (pharmacyOrderLines.length > 0) {
          await checkPharmacyOrderPermission(
            req,
            pharmacyOrderLines.map(line => line.medicationId),
          );

          const { orderingClinicianId } = req.body.pharmacyOrder ?? {};
          if (!orderingClinicianId) {
            throw new InvalidParameterError(
              'A pharmacy order placed from a discharge must have an ordering prescriber.',
            );
          }

          await createPharmacyOrder({
            models,
            encounterId: id,
            facilityId: req.facilityId,
            orderingClinicianId,
            // Anything ordered as part of a discharge is an outpatient/discharge prescription,
            // whatever the facility's default prescription type is.
            isDischargePrescription: true,
            lines: pharmacyOrderLines,
          });
        }
      }

      if (req.body.locationId != null) {
        const location = await models.Location.findByPk(req.body.locationId);
        if (!location) {
          throw new InvalidOperationError('Invalid location specified');
        }
      }

      await lockedEncounter.update({ ...req.body, systemNote }, user);
      if (req.body.dietIds) {
        const dietIds = JSON.parse(req.body.dietIds);
        await lockedEncounter.setDiets(dietIds);
      }

      // An admission (encounterType change), discharge (endDate) or ward move (locationId) changes
      // the bed fee — recompute now so the nights land on the invoice immediately, rather than
      // waiting for the next nightly BedFeeCharger run (which would miss them entirely if the
      // invoice is finalised first).
      if (
        req.body.discharge ||
        req.body.endDate != null ||
        req.body.locationId != null ||
        req.body.encounterType != null
      ) {
        const location = await models.Location.findByPk(lockedEncounter.locationId, {
          attributes: ['facilityId'],
        });
        const facilitySettings = location && req.settings[location.facilityId];
        if (facilitySettings) {
          await models.Invoice.recalculateBedFee(
            lockedEncounter,
            facilitySettings,
            getPrimaryTimeZone(),
          );
        }
      }
      return lockedEncounter;
    });
    res.send(encounterObject);
  }),
);

encounter.post(
  '/:id/cancelPreAdmission',
  asyncHandler(async (req, res) => {
    const { db, models, user, params, body } = req;
    req.checkPermission('write', 'Encounter');
    const { reasonForCancellation } = cancelPreAdmissionSchema.parse(
      withoutBlankValues(body ?? {}),
    );

    const existingEncounter = await models.Encounter.findByPk(params.id);
    if (!existingEncounter) throw new NotFoundError();
    req.checkPermission('write', existingEncounter);

    const now = getCurrentDateTimeString();
    const encounterObject = await db.transaction(async () => {
      // Re-read under a row lock, so a second cancel waits for the first and then finds it closed.
      // NO KEY UPDATE, as a plain UPDATE takes, so inserting child rows is not blocked
      const lockedEncounter = await models.Encounter.findByPk(params.id, {
        lock: Transaction.LOCK.NO_KEY_UPDATE,
      });
      if (!lockedEncounter) throw new NotFoundError();
      if (
        lockedEncounter.encounterType !== ENCOUNTER_TYPES.PRE_ADMISSION ||
        lockedEncounter.endDate
      ) {
        throw new InvalidOperationError('Only an active pre-admission can be cancelled');
      }
      // A single line, so the reason cannot pass for a system note line of its own
      const singleLineReason = reasonForCancellation?.replace(/\s+/g, ' ');
      const systemNote = `Cancelled pre-admission.${
        singleLineReason ? ` Reason: ${singleLineReason}` : ''
      }`;
      await lockedEncounter.update(
        {
          endDate: now,
          discharge: { dischargerId: user.id },
          systemNote,
          submittedTime: now,
        },
        user,
      );
      return lockedEncounter;
    });
    res.send(encounterObject);
  }),
);

encounter.get('/:id/dischargeDraft', getDischargeDraft);
encounter.put('/:id/dischargeDraft', saveDischargeDraft);
encounter.delete('/:id/dischargeDraft', discardDischargeDraft);

encounter.get('/:id/syndromicSurveillance', getEncounterSyndromicSurveillance);
encounter.post('/:id/syndromicSurveillance/surveyResponse', submitEncounterSyndromicSurveillance);
encounter.get(
  '/:id/syndromicSurveillance/dischargeSurvey',
  getDischargeSyndromicSurveillanceSurvey,
);
encounter.post(
  '/:id/syndromicSurveillance/dischargeSurveyResponse',
  submitDischargeSyndromicSurveillance,
);

encounter.post(
  '/:id/notes',
  asyncHandler(async (req, res) => {
    const { models, body, params } = req;
    const { id } = params;
    req.checkPermission('write', 'Encounter');
    const owner = await models.Encounter.findByPk(id);
    if (!owner) {
      throw new NotFoundError();
    }
    req.checkPermission('write', owner);
    const note = await owner.createNote(body);

    res.send(note);
  }),
);

encounter.post(
  '/:id/documentMetadata',
  asyncHandler(async (req, res) => {
    const { models, params } = req;
    // TODO: figure out permissions with Attachment and DocumentMetadata
    req.checkPermission('write', 'DocumentMetadata');

    // Make sure the specified encounter exists
    const specifiedEncounter = await models.Encounter.findByPk(params.id);
    if (!specifiedEncounter) {
      throw new NotFoundError();
    }

    // Create file on the central server
    const uploaded = await uploadAttachment(req, DOCUMENT_SIZE_LIMIT);

    const documentMetadataObject = await createDocumentMetadata(
      req,
      { encounterId: params.id },
      uploaded,
    );

    res.send(documentMetadataObject);
  }),
);

encounter.post('/:id/createPatientLetter', createPatientLetter('Encounter', 'encounterId'));

encounter.post(
  '/:id/pharmacyOrder',
  asyncHandler(async (req, res) => {
    const { db, models, params, body } = req;
    const { id } = params;
    req.checkPermission('write', 'Encounter');
    req.checkPermission('read', 'Medication');
    req.checkPermission('create', 'MedicationRequest');
    const encounterObject = await models.Encounter.findByPk(id);
    if (!encounterObject) throw new NotFoundError();

    const {
      orderingClinicianId,
      comments,
      isDischargePrescription,
      pharmacyOrderPrescriptions,
      facilityId,
      date,
    } = body;

    const prescriptionRecords = await models.Prescription.findAll({
      where: { id: pharmacyOrderPrescriptions.map(p => p.prescriptionId) },
      attributes: ['id', 'medicationId', 'quantity'],
    });

    await checkSensitiveMedicationPermission(
      prescriptionRecords.map(p => p.medicationId),
      req,
      'read',
    );

    const result = await db.transaction(() =>
      createPharmacyOrder({
        models,
        encounterId: id,
        facilityId,
        orderingClinicianId,
        comments,
        isDischargePrescription,
        date,
        lines: pharmacyOrderPrescriptions,
      }),
    );

    res.send(result);
  }),
);

encounter.delete('/:id/documentMetadata/:documentMetadataId', deleteDocumentMetadata);

encounter.delete('/:id', deleteEncounter);

const encounterRelations = permissionCheckingRouter('read', 'Encounter');
encounterRelations.get(
  '/:id/discharge',
  asyncHandler(async (req, res) => {
    const {
      models: { Discharge },
      params,
    } = req;
    req.checkPermission('read', 'Discharge');

    const discharge = await Discharge.findOne({
      where: {
        encounterId: params.id,
      },
      include: Discharge.getFullReferenceAssociations(),
    });
    if (!discharge) throw new NotFoundError();
    await req.audit?.access?.({
      recordId: discharge.id,
      frontEndContext: params,
      model: Discharge,
    });

    const plain = discharge.get({ plain: true });
    plain.address = await discharge.address();
    res.send(plain);
  }),
);
encounterRelations.get('/:id/legacyVitals', simpleGetList('Vitals', 'encounterId'));
const DISPROVEN_DIAGNOSES_LAST = literal(
  `CASE WHEN "EncounterDiagnosis"."certainty" = '${DIAGNOSIS_CERTAINTY.DISPROVEN}' THEN 1 ELSE 0 END`,
);

// is_primary is nullable, and a diagnosis without it set is not primary, so it sorts among the
// secondary diagnoses rather than wherever Postgres puts NULLs by default.
const IS_PRIMARY_DIAGNOSIS = literal('COALESCE("EncounterDiagnosis"."is_primary", false)');
const orderByIsPrimary = direction => [IS_PRIMARY_DIAGNOSIS, direction];

const getRequestedDiagnosisOrder = (orderBy, direction) =>
  orderBy === 'isPrimary' ? orderByIsPrimary(direction) : [...orderBy.split('.'), direction];

// Primary diagnoses first and disproven ones last by default. Either way they are then sorted
// alphabetically by diagnosis, unless that is already the requested sort.
const buildEncounterDiagnosisOrder = ({ orderBy, order }) => {
  const leadingOrder = orderBy
    ? [getRequestedDiagnosisOrder(orderBy, order.toUpperCase())]
    : [DISPROVEN_DIAGNOSES_LAST, orderByIsPrimary('DESC')];
  const alphabeticalOrder = orderBy === 'Diagnosis.name' ? [] : [['Diagnosis', 'name', 'ASC']];
  return [...leadingOrder, ...alphabeticalOrder];
};

encounterRelations.get(
  '/:id/diagnoses',
  simpleGetList('EncounterDiagnosis', 'encounterId', {
    additionalFilters: {
      // Certainty is nullable, and `<>` alone would leave out the diagnoses without one as well.
      certainty: {
        [Op.or]: [{ [Op.ne]: DIAGNOSIS_CERTAINTY.ERROR }, { [Op.is]: null }],
      },
    },
    // For the diagnosis table's clinician column. Joined here rather than in the model's list
    // associations, which every diagnosis query uses, and narrowed to what the table shows, as
    // this list also loads with every encounter.
    include: [{ association: 'clinician', attributes: ['id', 'displayName'] }],
    buildOrder: buildEncounterDiagnosisOrder,
  }),
);
encounterRelations.get(
  '/:id/medications',
  asyncHandler(async (req, res) => {
    const { models, params, query, db, settings } = req;
    const { Prescription } = models;
    const {
      order = 'ASC',
      orderBy = 'medication.name',
      rowsPerPage,
      page,
      marDate,
      facilityId,
    } = query;

    req.checkPermission('list', 'Medication');

    // medication is included explicitly below with its referenceDrug nested include
    const associations = (Prescription.getListReferenceAssociations() || []).filter(
      association => association !== 'medication',
    );

    const medicationFilter = {};
    const canListSensitiveMedication = req.ability.can('list', 'SensitiveMedication');
    if (!canListSensitiveMedication) {
      medicationFilter['$medication.referenceDrug.is_sensitive$'] = false;
    }

    const baseQueryOptions = {
      where: medicationFilter,
      order: [
        [
          literal('CASE WHEN "discontinued" IS NULL OR "discontinued" = false THEN 1 ELSE 0 END'),
          'DESC',
        ],
        ...(orderBy ? [[...orderBy.split('.'), order.toUpperCase()]] : []),
        ['date', 'ASC'],
      ],

      include: [
        ...associations,
        {
          model: models.EncounterPrescription,
          as: 'encounterPrescription',
          include: {
            model: models.EncounterPausePrescription,
            as: 'pausePrescriptions',
            attributes: ['pauseDuration', 'pauseTimeUnit', 'pauseEndDate'],
            where: {
              pauseEndDate: {
                [Op.gt]: getCurrentDateTimeString(),
              },
            },
            required: false,
          },
          attributes: ['id', 'encounterId', 'isSelectedForDischarge'],
          where: {
            encounterId: params.id,
          },
        },
        {
          model: models.ReferenceData,
          as: 'medication',
          include: {
            model: models.ReferenceDrug,
            as: 'referenceDrug',
            attributes: [
              'referenceDataId',
              'isSensitive',
              'dosingUnit',
              'dispensingUnit',
              ...DRUG_LIMIT_FIELDS,
            ],
            include: facilityId
              ? [
                  {
                    model: models.ReferenceDrugFacility,
                    as: 'facilities',
                    where: { facilityId },
                    required: false,
                  },
                ]
              : [],
          },
        },
      ],
    };

    // Add medicationAdministrationRecords with condition for same day
    if (marDate) {
      req.checkPermission('list', 'MedicationAdministration');

      const facilityTimeZone = await settings[facilityId]?.get('facilityTimeZone');
      const primaryTimeZone = getPrimaryTimeZone();
      const boundaries = getDayBoundaries(marDate, primaryTimeZone, facilityTimeZone);
      const startOfMarDate = boundaries?.start ?? `${marDate} 00:00:00`;
      const endOfMarDate = boundaries?.end ?? `${marDate} 23:59:59`;
      baseQueryOptions.include.push({
        model: models.MedicationAdministrationRecord,
        as: 'medicationAdministrationRecords',
        where: {
          dueAt: {
            [Op.gte]: startOfMarDate,
            [Op.lte]: endOfMarDate,
          },
        },
        include: [
          {
            association: 'reasonNotGiven',
            attributes: ['id', 'name', 'type'],
          },
          {
            association: 'recordedByUser',
            attributes: ['id', 'displayName'],
          },
        ],
        required: false,
      });

      baseQueryOptions.where = {
        ...baseQueryOptions.where,
        startDate: {
          [Op.lte]: endOfMarDate,
        },
        [Op.and]: [
          {
            [Op.or]: [
              { discontinuedDate: { [Op.is]: null } },
              { discontinuedDate: { [Op.gt]: startOfMarDate } },
            ],
          },
          {
            [Op.or]: [{ endDate: null }, { endDate: { [Op.gt]: startOfMarDate } }],
          },
        ],
      };
    }

    const count = await Prescription.count({
      ...baseQueryOptions,
      distinct: true,
    });

    const prescriptions = await Prescription.findAll({
      ...baseQueryOptions,
      // The sensitive-medication filter references the nested medication->referenceDrug join.
      // Applying a limit would otherwise make Sequelize emit that join inside a subquery while
      // leaving the WHERE outside it, and Postgres reports a missing FROM-clause entry.
      subQuery: false,
      limit: rowsPerPage,
      offset: page && rowsPerPage ? page * rowsPerPage : undefined,
    });

    let responseData = prescriptions.map(p => p.forResponse());
    if (responseData.length > 0) {
      const prescriptionIds = responseData.map(p => p.id);
      // The newest pharmacy order per prescription, and whether that request has been dispensed,
      // so the medication tables can show a last-sent date with the state of the request.
      const [lastOrderedRows] = await db.query(
        `
        SELECT DISTINCT ON (pop.prescription_id)
          pop.prescription_id,
          po.date AS last_ordered_at,
          pop.is_completed
        FROM pharmacy_order_prescriptions pop
        INNER JOIN pharmacy_orders po ON po.id = pop.pharmacy_order_id
        WHERE pop.prescription_id IN (:prescriptionIds)
          AND pop.deleted_at IS NULL
          AND po.deleted_at IS NULL
        ORDER BY pop.prescription_id, po.date DESC, pop.created_at DESC
      `,
        { replacements: { prescriptionIds } },
      );
      const lastOrderedAts = keyBy(lastOrderedRows, 'prescription_id');

      // Which single request to surface in a "last sent" column: the earliest one still awaiting
      // dispense, else the most recent dispensed one. Distinct from lastOrderedAt above, which
      // answers "when was this last sent" for recency checks — see getDisplayedPharmacyRequest.
      const pharmacyRequests = await getDisplayedPharmacyRequest(
        db,
        'prescription_id',
        prescriptionIds,
      );

      const latestModifiedDispenses =
        await Prescription.getLatestModifiedDispensesByPrescriptionId(prescriptionIds);

      responseData = responseData.map(p => ({
        ...p,
        lastOrderedAt: lastOrderedAts[p.id]?.last_ordered_at,
        isLastOrderDispensed: lastOrderedAts[p.id]?.is_completed ?? null,
        pharmacyRequestAt: pharmacyRequests[p.id]?.date ?? null,
        isPharmacyRequestDispensed: pharmacyRequests[p.id]?.is_completed ?? null,
        latestModifiedDispense: latestModifiedDispenses[p.id] ?? null,
      }));
    }

    res.send({ count, data: responseData });
  }),
);

encounterRelations.get('/:id/procedures', simpleGetList('Procedure', 'encounterId'));
encounterRelations.get(
  '/:id/labRequests',
  getLabRequestList('encounterId', {
    additionalFilters: {
      status: {
        [Op.notIn]: [LAB_REQUEST_STATUSES.DELETED, LAB_REQUEST_STATUSES.ENTERED_IN_ERROR],
      },
    },
  }),
);

encounterRelations.get('/:id/referral', simpleGetList('Referral', 'completingEncounterId'));
encounterRelations.get('/:id/triages', simpleGetList('Triage', 'encounterId'));
encounterRelations.get(
  '/:id/documentMetadata',
  paginatedGetList('DocumentMetadata', 'encounterId'),
);
encounterRelations.get(
  '/:id/imagingRequests',
  asyncHandler(async (req, res) => {
    req.checkPermission('list', 'ImagingRequest');

    const {
      models: { ImagingRequest },
      params: { id: encounterId },
      query: {
        includeNotes: includeNotesStr = 'true',
        order = 'ASC',
        orderBy = 'createdAt',
        page,
        rowsPerPage,
        status,
      },
      settings,
    } = req;
    const includeNote = includeNotesStr === 'true';

    const isInvoicingEnabled = await settings[req.facilityId]?.get('features.invoicing.enabled');

    // Only apply approved sort when the computed attribute is available
    const effectiveOrderBy = orderBy === 'approved' && !isInvoicingEnabled ? 'createdAt' : orderBy;
    const sortingByApproved = effectiveOrderBy === 'approved';

    const where = {
      encounterId,
      status: status || {
        [Op.notIn]: [
          IMAGING_REQUEST_STATUS_TYPES.DELETED,
          IMAGING_REQUEST_STATUS_TYPES.ENTERED_IN_ERROR,
        ],
      },
    };

    // When sorting by the computed `approved` attribute, subQuery must be false so ORDER BY
    // works with limit. Omit BelongsToMany `areas` from that query (separate is HasMany-only;
    // a join would make limit count area rows) and load areas in a follow-up instead.
    // Otherwise keep the normal list associations in a single query.
    const { count, rows } = await ImagingRequest.findAndCountAll({
      where,
      order: ImagingRequest.getOrder(effectiveOrderBy, order),
      include: sortingByApproved
        ? ['requestedBy', { association: 'results', separate: true }]
        : ImagingRequest.getListReferenceAssociations(),
      attributes: {
        include: [...(isInvoicingEnabled ? [ImagingRequest.getApprovedAttribute()] : [])],
      },
      limit: rowsPerPage,
      offset: page && rowsPerPage ? page * rowsPerPage : undefined,
      distinct: true,
      ...(sortingByApproved ? { subQuery: false } : {}),
    });

    // BelongsToMany getters ignore setDataValue; keep areas from this query for the response
    const areasById = new Map();
    if (sortingByApproved && rows.length > 0) {
      const withAreas = await ImagingRequest.findAll({
        where: { id: { [Op.in]: rows.map(ir => ir.id) } },
        include: ['areas'],
      });
      for (const ir of withAreas) areasById.set(ir.id, ir.areas ?? []);
    }

    const data = await Promise.all(
      rows.map(async ir => {
        const areas = (sortingByApproved ? areasById.get(ir.id) : ir.areas) ?? [];
        return {
          ...ir.forResponse(),
          ...(includeNote ? await ir.extractNotes() : undefined),
          areas: areas?.map(area => area.forResponse()),
          results: ir.results?.map(result => result.forResponse()) ?? [],
        };
      }),
    );

    res.send({ count, data });
  }),
);

encounterRelations.get('/:id/notes', noteListHandler(NOTE_RECORD_TYPES.ENCOUNTER));

encounterRelations.get(
  '/:id/notes/noteTypes',
  asyncHandler(async (req, res) => {
    const { models, params } = req;
    const encounterId = params.id;
    const noteTypeCounts = await models.Note.count({
      group: ['noteTypeId'],
      where: { recordId: encounterId, recordType: 'Encounter' },
    });
    const noteTypeToCount = {};
    noteTypeCounts.forEach(n => {
      noteTypeToCount[n.noteTypeId] = n.count;
    });
    res.send({ data: noteTypeToCount });
  }),
);

encounterRelations.get(
  '/:id/notes/:noteId/changelogs',
  noteChangelogsHandler(NOTE_RECORD_TYPES.ENCOUNTER),
);

encounterRelations.get(
  '/:id/invoice',
  asyncHandler(async (req, res) => {
    const { models, params } = req;
    const { Invoice, InvoicePriceList } = models;
    req.checkPermission('read', 'Invoice');
    const encounterId = params.id;
    const invoicePriceListId = await InvoicePriceList.getIdForPatientEncounter(encounterId);

    const invoiceRecord = await Invoice.findOne({
      where: { encounterId },
      include: Invoice.getFullReferenceAssociations(invoicePriceListId),
      order: [
        [{ model: models.InvoiceItem, as: 'items' }, 'orderDate', 'ASC'],
        [{ model: models.InvoiceItem, as: 'items' }, 'createdAt', 'ASC'],
        [{ model: models.InvoicePayment, as: 'payments' }, 'date', 'ASC'],
      ],
    });
    if (!invoiceRecord) {
      // Return null rather than a 404 as it is a valid scenario for there not to be an invoice.
      // res.json, not res.send: send writes an empty body, which the client cannot parse.
      return res.json(null);
    }

    await req.audit.access({
      recordId: invoiceRecord.id,
      frontEndContext: params,
      model: Invoice,
    });

    const responseRecord = invoiceForResponse(invoiceRecord);
    const priceList = await InvoicePriceList.findByPk(invoicePriceListId, { raw: true });
    res.send({ ...responseRecord, priceList });
  }),
);

const PROGRAM_RESPONSE_SORT_KEYS = {
  endTime: 'end_time',
  submittedBy: 'submitted_by',
  programName: 'program_name',
  surveyName: 'survey_name',
  resultText: 'result_text',
};

encounterRelations.get(
  '/:id/programResponses',
  asyncHandler(async (req, res) => {
    const { db, models, params, query } = req;
    req.checkPermission('list', 'SurveyResponse');
    const encounterId = params.id;
    const surveyType = 'programs';
    const { order = 'asc', orderBy = 'endTime' } = query;
    const sortKey = PROGRAM_RESPONSE_SORT_KEYS[orderBy] || PROGRAM_RESPONSE_SORT_KEYS.endTime;
    const sortDirection = order.toLowerCase() === 'asc' ? 'ASC' : 'DESC';

    const permittedSurveyIds = await getPermittedSurveyIds(req, models);

    if (!permittedSurveyIds.length) {
      res.send({
        data: [],
        count: 0,
      });
      return;
    }

    const { count, data } = await runPaginatedQuery(
      db,
      models.SurveyResponse,
      `
        SELECT COUNT(1) as count
        FROM
          survey_responses
          LEFT JOIN encounters
            ON (survey_responses.encounter_id = encounters.id)
          LEFT JOIN surveys
            ON (survey_responses.survey_id = surveys.id)
        WHERE
          survey_responses.encounter_id = :encounterId
        AND
          surveys.survey_type = :surveyType
        AND
          surveys.id IN (:surveyIds)
        AND
          encounters.deleted_at IS NULL
        AND
          survey_responses.deleted_at IS NULL
        AND survey_responses.id NOT IN (SELECT survey_response_id FROM procedure_survey_responses)
      `,
      `
        SELECT
          survey_responses.*,
          surveys.name as survey_name,
          programs.name as program_name,
          COALESCE(survey_user.display_name, encounter_user.display_name) as submitted_by,
          survey_responses.edited_time IS NOT NULL AS is_edited
        FROM
          survey_responses
          LEFT JOIN surveys
            ON (survey_responses.survey_id = surveys.id)
          LEFT JOIN programs
            ON (programs.id = surveys.program_id)
          LEFT JOIN encounters
            ON (encounters.id = survey_responses.encounter_id)
          LEFT JOIN users encounter_user
            ON (encounter_user.id = encounters.examiner_id)
          LEFT JOIN users survey_user
            ON (survey_user.id = survey_responses.user_id)
        WHERE
          survey_responses.encounter_id = :encounterId
        AND
          surveys.survey_type = :surveyType
        AND
          surveys.id IN (:surveyIds)
        AND
          survey_responses.deleted_at IS NULL
        AND
          encounters.deleted_at is null
        AND survey_responses.id NOT IN (SELECT survey_response_id FROM procedure_survey_responses)
        ORDER BY ${sortKey} ${sortDirection}
      `,
      { encounterId, surveyType, surveyIds: permittedSurveyIds },
      query,
    );

    res.send({
      count: parseInt(count, 10),
      data,
    });
  }),
);

encounterRelations.delete('/:id/programResponses/:surveyResponseId', deleteSurveyResponse);

encounterRelations.get(
  '/:id/vitals',
  fetchAnswersWithHistory({
    permissionAction: 'list',
    permissionNoun: 'Vitals',
  }),
);

encounterRelations.get(
  '/:id/graphData/vitals/:dataElementId',
  fetchGraphData({
    permissionAction: 'list',
    permissionNoun: 'Vitals',
    dateDataElementId: VITALS_DATA_ELEMENT_IDS.dateRecorded,
  }),
);

encounterRelations.get(
  '/:id/initialChart',
  asyncHandler(async (req, res) => {
    const { models, params } = req;
    const { id: encounterId } = params;
    const chartSurvey = await models.SurveyResponse.findAll({
      attributes: ['survey.*'],
      where: { encounterId },
      include: [
        {
          attributes: ['id', 'name'],
          required: true,
          model: models.Survey,
          as: 'survey',
          where: {
            surveyType: [SURVEY_TYPES.SIMPLE_CHART, SURVEY_TYPES.COMPLEX_CHART],
          },
        },
      ],
      order: [['survey', 'name', 'ASC']],
      group: [['survey.id']],
    });
    req.flagPermissionChecked();
    const allowedSurvey = chartSurvey.find(response =>
      req.ability.can('list', subject('Charting', { id: response.survey.id })),
    );

    res.send({
      data: allowedSurvey,
    });
  }),
);

encounterRelations.get(
  '/:id/graphData/charts/:dataElementId',
  fetchGraphData({
    permissionAction: 'read',
    permissionNoun: 'Charting',
    dateDataElementId: CHARTING_DATA_ELEMENT_IDS.dateRecorded,
  }),
);

encounterRelations.get(
  '/:id/charts/:surveyId',
  fetchAnswersWithHistory({
    permissionAction: 'read',
    permissionNoun: 'Charting',
  }),
);

const encounterTasksQuerySchema = z.object({
  order: z.preprocess(
    value => (typeof value === 'string' ? value.toUpperCase() : value),
    z.enum(['ASC', 'DESC']).optional().default('ASC'),
  ),
  orderBy: z.enum(['dueTime', 'name']).optional().default('dueTime'),
  statuses: z
    .array(z.enum(Object.values(TASK_STATUSES)))
    .optional()
    .default([TASK_STATUSES.TODO]),
  assignedTo: z.string().optional(),
  page: z.coerce.number().optional().default(0),
  rowsPerPage: z.coerce.number().optional().default(10),
});
encounterRelations.get(
  '/:id/tasks',
  asyncHandler(async (req, res) => {
    const { models, params, settings, facilityId } = req;
    const { Task } = models;
    const { id: encounterId } = params;

    const query = await encounterTasksQuerySchema.parseAsync(req.query);
    const { order, orderBy, assignedTo, statuses, page, rowsPerPage } = query;

    req.checkPermission('list', 'Tasking');

    const upcomingTasksTimeFrame = await settings[facilityId].get('tasking.upcomingTasksTimeFrame');
    const overdueTasksTimeFrame = await settings[facilityId].get(
      'tasking.encounterOverdueTasksTimeFrame',
    );
    const baseQueryOptions = {
      where: {
        encounterId,
        status: { [Op.in]: statuses },
        dueTime: {
          [Op.lte]: toPrimaryDateTimeString(add(new Date(), { hours: upcomingTasksTimeFrame })),
          ...(overdueTasksTimeFrame != null && {
            [Op.gte]: toPrimaryDateTimeString(sub(new Date(), { hours: overdueTasksTimeFrame })),
          }),
        },
        taskType: {
          [Op.notIn]: DASHBOARD_ONLY_TASK_TYPES,
        },
        ...(assignedTo && {
          [Op.and]: literal(`
            EXISTS (
              SELECT 1 FROM "task_designations" AS td
              WHERE (
                "td"."designation_id" = :assignedTo
                AND "td"."task_id" = "Task"."id"
              )
            )
          `),
        }),
      },
      replacements: { assignedTo },
    };
    const queryResults = await Task.findAll({
      ...baseQueryOptions,
      order: [
        [orderBy, order.toUpperCase()],
        ['highPriority', 'DESC'],
        ['name', 'ASC'],
      ],
      limit: rowsPerPage,
      offset: page * rowsPerPage,
      include: [...Task.getFullReferenceAssociations(), 'parentTask'],
    });
    const results = queryResults.map(x => x.forResponse());

    const count = await Task.count(baseQueryOptions);
    res.send({ data: results, count });
  }),
);

encounterRelations.get(
  '/:id/charts/:chartSurveyId/chartInstances',
  fetchChartInstances({
    permissionAction: 'list',
  }),
);

encounterRelations.delete('/:id/chartInstances/:chartInstanceResponseId', deleteChartInstance());

encounter.use(encounterRelations);
