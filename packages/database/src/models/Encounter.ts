import { Op, DataTypes } from 'sequelize';
import { capitalize, isEqual } from 'es-toolkit/compat';

import {
  ENCOUNTER_TYPE_VALUES,
  ENCOUNTER_TYPES,
  EncounterChangeType,
  NOTE_TYPES,
  SYNC_DIRECTIONS,
  SYSTEM_USER_UUID,
  TASK_DELETE_RECORDED_IN_ERROR_REASON_ID,
  isPreAdmissionLocationId,
  type EncounterType,
} from '@tamanu/constants';
import { InvalidOperationError } from '@tamanu/errors';
import { dischargeOutpatientEncounters } from '@tamanu/shared/utils/dischargeOutpatientEncounters';
import { getCurrentDateTimeString } from '@tamanu/utils/dateTime';

import { Model } from './Model';
import {
  dateTimeType,
  dateType,
  type InitOptions,
  type ModelProperties,
  type Models,
} from '../types/model';
import type { Location } from './Location';
import type { Patient } from './Patient';
import type { Discharge } from './Discharge';
import type { ReferenceData } from './ReferenceData';

import { onCreateEncounterMarkPatientForSync } from '../utils/onCreateEncounterMarkPatientForSync';
import { createChangeRecorders } from '../utils/recordModelChanges';
import { getStoredNoteDateFormatters } from '../utils/storedNoteDateFormatters';
import type { SessionConfig } from '../types/sync';
import type { User } from './User';
import { buildEncounterLinkedLookupSelect } from '../sync/buildEncounterLinkedLookupFilter';

const encounterTypes = new Set<string>(ENCOUNTER_TYPE_VALUES);
function isEncounterType(value: unknown): value is EncounterType {
  return typeof value === 'string' && encounterTypes.has(value);
}

export class Encounter extends Model {
  declare id: string;
  declare encounterType?: EncounterType;
  declare startDate: string;
  declare endDate?: string;
  declare estimatedEndDate?: string;
  declare plannedAdmissionDate?: string;
  declare reasonForEncounter?: string;
  declare deviceId?: string;
  declare plannedLocationStartTime?: string;
  declare patientId: string;
  declare examinerId?: string;
  declare locationId?: string;
  declare plannedLocationId?: string;
  declare departmentId?: string;
  declare patientBillingTypeId?: string;
  declare referralSourceId?: string;

  declare location?: Location;
  declare patient?: Patient;
  declare discharge?: Discharge;

  static initModel(
    { primaryKey, hackToSkipEncounterValidation, ...options }: InitOptions,
    models: Models,
  ) {
    let validate: InitOptions['validate'] = {};
    if (!hackToSkipEncounterValidation) {
      validate = {
        mustHaveValidEncounterType() {
          if (!this.deletedAt && !isEncounterType(this.encounterType)) {
            throw new InvalidOperationError('An encounter must have a valid encounter type.');
          }
        },
        mustHavePatient() {
          if (!this.deletedAt && !this.patientId) {
            throw new InvalidOperationError('An encounter must have a patient.');
          }
        },
        mustHaveDepartment() {
          if (!this.deletedAt && !this.departmentId) {
            throw new InvalidOperationError('An encounter must have a department.');
          }
        },
        mustHaveLocation() {
          if (!this.deletedAt && !this.locationId) {
            throw new InvalidOperationError('An encounter must have a location.');
          }
        },
        mustHaveExaminer() {
          if (!this.deletedAt && !this.examinerId) {
            throw new InvalidOperationError('An encounter must have an examiner.');
          }
        },
        mustHavePlannedAdmissionDate() {
          if (
            !this.deletedAt &&
            this.encounterType === ENCOUNTER_TYPES.PRE_ADMISSION &&
            !this.plannedAdmissionDate
          ) {
            throw new InvalidOperationError(
              'A pre-admission encounter must have a planned admission date.',
            );
          }
        },
        // Only a pre-admission sits in its facility's placeholder location, and nothing plans a
        // move into it. Checked here so every writer of encounters is covered, not only the
        // encounter routes. spec: specs/encounters/pre-admission.md
        // Only looks at a new record or a change to what it concerns: a synced create skips
        // validation, and a row already in the placeholder must still be able to be closed.
        onlyPreAdmissionInPlaceholderLocation() {
          if (this.deletedAt) return;
          const isRelevantChange =
            this.isNewRecord ||
            this.changed('locationId') ||
            this.changed('plannedLocationId') ||
            this.changed('encounterType');
          if (!isRelevantChange) return;
          const isInPlaceholder =
            isPreAdmissionLocationId(this.locationId) &&
            this.encounterType !== ENCOUNTER_TYPES.PRE_ADMISSION;
          if (isInPlaceholder || isPreAdmissionLocationId(this.plannedLocationId)) {
            throw new InvalidOperationError(
              'Only a pre-admission can be in the pre-admission location',
            );
          }
        },
      };
    }
    super.init(
      {
        id: primaryKey,
        encounterType: DataTypes.STRING(31),
        startDate: dateTimeType('startDate', {
          allowNull: false,
        }),
        endDate: dateTimeType('endDate'),
        estimatedEndDate: dateType('estimatedEndDate'),
        plannedAdmissionDate: dateType('plannedAdmissionDate'),
        reasonForEncounter: DataTypes.TEXT,
        deviceId: DataTypes.TEXT,
        plannedLocationStartTime: dateTimeType('plannedLocationStartTime'),
      },
      {
        ...options,
        validate,
        syncDirection: SYNC_DIRECTIONS.BIDIRECTIONAL,
        hooks: {
          async afterDestroy(encounter: Encounter, opts) {
            const deletionReason = await models.ReferenceData.findByPk(
              TASK_DELETE_RECORDED_IN_ERROR_REASON_ID,
            );

            // update endtime for all parent tasks of this encounter
            await models.Task.update(
              {
                endTime: getCurrentDateTimeString(),
                deletedReasonForSyncId: deletionReason?.id ?? null,
              },
              {
                where: {
                  encounterId: encounter.id,
                  parentTaskId: null,
                  frequencyValue: { [Op.not]: null },
                  frequencyUnit: { [Op.not]: null },
                },
                transaction: opts.transaction,
              },
            );

            // set deletion info for all tasks of this encounter
            await models.Task.update(
              {
                deletedByUserId: SYSTEM_USER_UUID,
                deletedReasonId: deletionReason?.id ?? null,
                deletedTime: getCurrentDateTimeString(),
              },
              { where: { encounterId: encounter.id }, transaction: opts.transaction },
            );

            // delete all tasks of this encounter
            await models.Task.destroy({
              where: { encounterId: encounter.id },
              transaction: opts.transaction,
              individualHooks: true,
            });

            /** clean up all notifications */
            await models.Notification.destroy({
              where: {
                metadata: {
                  [Op.contains]: { encounterId: encounter.id },
                },
              },
              transaction: opts.transaction,
              individualHooks: true,
            });

            // Deleting an encounter soft-deletes it, so the drafts' foreign key never cascades.
            // They are working state for an encounter that no longer exists, so clear them here.
            await models.EncounterDischargeDraft.destroy({
              where: { encounterId: encounter.id },
              transaction: opts.transaction,
              force: true,
            });
          },
          afterUpdate: async (encounter: Encounter, opts) => {
            if (encounter.endDate && !encounter.previous('endDate')) {
              await models.Task.onEncounterDischarged(encounter, opts?.transaction ?? undefined);
              await models.MedicationAdministrationRecord.removeInvalidMedicationAdministrationRecords(
                opts?.transaction,
              );
            }
          },
        },
      },
    );
    onCreateEncounterMarkPatientForSync(this);
  }

  static getFullReferenceAssociations() {
    return [
      'department',
      'examiner',
      {
        association: 'location',
        include: ['facility', 'locationGroup'],
      },
      {
        association: 'plannedLocation',
        include: ['facility', 'locationGroup'],
      },
      'referralSource',
      'diets',
      {
        association: 'triages',
        include: ['chiefComplaint', 'secondaryComplaint'],
      },
    ];
  }

  static initRelations(models: Models) {
    this.hasOne(models.Discharge, {
      foreignKey: 'encounterId',
      as: 'discharge',
    });

    this.hasOne(models.Invoice, {
      foreignKey: 'encounterId',
      as: 'invoice',
    });

    this.belongsTo(models.Patient, {
      foreignKey: { name: 'patientId', allowNull: false },
      as: 'patient',
    });

    this.belongsTo(models.User, {
      foreignKey: 'examinerId',
      as: 'examiner',
    });

    this.belongsTo(models.Location, {
      foreignKey: 'locationId',
      as: 'location',
    });

    this.belongsTo(models.Location, {
      foreignKey: 'plannedLocationId',
      as: 'plannedLocation',
    });

    this.belongsTo(models.Department, {
      foreignKey: 'departmentId',
      as: 'department',
    });

    this.hasMany(models.SurveyResponse, {
      foreignKey: 'encounterId',
      as: 'surveyResponses',
    });

    this.hasMany(models.Referral, {
      foreignKey: 'initiatingEncounterId',
      as: 'initiatedReferrals',
    });
    this.hasMany(models.Referral, {
      foreignKey: 'completingEncounterId',
      as: 'completedReferrals',
    });

    this.hasMany(models.AdministeredVaccine, {
      foreignKey: 'encounterId',
      as: 'administeredVaccines',
    });

    this.hasMany(models.EncounterDiagnosis, {
      foreignKey: 'encounterId',
      as: 'diagnoses',
    });

    this.belongsToMany(models.Prescription, {
      foreignKey: 'encounterId',
      as: 'medications',
      through: models.EncounterPrescription,
    });

    this.hasMany(models.LabRequest, {
      foreignKey: 'encounterId',
      as: 'labRequests',
    });

    this.hasMany(models.ImagingRequest, {
      foreignKey: 'encounterId',
      as: 'imagingRequests',
    });

    this.hasMany(models.Procedure, {
      foreignKey: 'encounterId',
      as: 'procedures',
    });

    this.hasMany(models.Vitals, {
      foreignKey: 'encounterId',
      as: 'vitals',
    });

    this.hasMany(models.Triage, {
      foreignKey: 'encounterId',
      as: 'triages',
    });

    this.hasMany(models.LabTestPanelRequest, {
      foreignKey: 'encounterId',
      as: 'labTestPanelRequests',
    });

    this.hasMany(models.DocumentMetadata, {
      foreignKey: 'encounterId',
      as: 'documents',
    });

    this.hasMany(models.EncounterHistory, {
      foreignKey: 'encounterId',
      as: 'encounterHistories',
    });

    this.belongsTo(models.ReferenceData, {
      foreignKey: 'patientBillingTypeId',
      as: 'patientBillingType',
    });

    this.belongsTo(models.ReferenceData, {
      foreignKey: 'referralSourceId',
      as: 'referralSource',
    });

    this.belongsToMany(models.ReferenceData, {
      through: models.EncounterDiet,
      as: 'diets',
      foreignKey: 'encounterId',
    });

    this.hasMany(models.Note, {
      foreignKey: 'recordId',
      as: 'notes',
      constraints: false,
      scope: {
        recordType: this.name,
      },
    });

    this.hasMany(models.EncounterHistory, {
      foreignKey: 'encounterId',
      as: 'encounterHistory',
    });

    this.hasMany(models.Appointment, {
      foreignKey: 'encounterId',
      as: 'appointments',
    });

    this.hasMany(models.Appointment, {
      foreignKey: 'linkEncounterId',
      as: 'linkedAppointments',
    });

    // this.hasMany(models.Procedure);
    // this.hasMany(models.Report);
  }

  static buildPatientSyncFilter(
    patientCount: number,
    markedForSyncPatientsTable: string,
    sessionConfig: SessionConfig,
  ) {
    const { syncAllLabRequests } = sessionConfig;
    const joins: string[] = [];
    const encountersToIncludeClauses: string[] = [];
    const updatedAtSyncTickClauses = ['encounters.updated_at_sync_tick > :since'];

    if (patientCount > 0) {
      encountersToIncludeClauses.push(
        `encounters.patient_id IN (SELECT patient_id FROM ${markedForSyncPatientsTable})`,
      );
    }

    // add any encounters with a lab request, if syncing all labs is turned on for facility server
    if (syncAllLabRequests) {
      joins.push(`
        LEFT JOIN (
          SELECT e.id, max(lr.updated_at_sync_tick) as lr_updated_at_sync_tick
          FROM encounters e
          INNER JOIN lab_requests lr ON lr.encounter_id = e.id
          WHERE (e.updated_at_sync_tick > :since OR lr.updated_at_sync_tick > :since)
          ${
            patientCount > 0
              ? `AND e.patient_id NOT IN (SELECT patient_id FROM ${markedForSyncPatientsTable}) -- no need to sync if it would be synced anyway`
              : ''
          }
          GROUP BY e.id
        ) AS encounters_with_labs ON encounters_with_labs.id = encounters.id
      `);

      encountersToIncludeClauses.push(`
        encounters_with_labs.id IS NOT NULL
      `);

      updatedAtSyncTickClauses.push(`
        encounters_with_labs.lr_updated_at_sync_tick > :since
      `);
    }

    if (encountersToIncludeClauses.length === 0) {
      return null;
    }

    return `
      ${joins.join('\n')}
      WHERE (
        ${encountersToIncludeClauses.join('\nOR')}
      )
      AND (
        ${updatedAtSyncTickClauses.join('\nOR')}
      )
    `;
  }

  static async buildSyncLookupQueryDetails() {
    return {
      select: await buildEncounterLinkedLookupSelect(this, {
        isLabRequestValue: 'new_labs.encounter_id IS NOT NULL',
      }),
      joins: `
        LEFT JOIN (
          SELECT DISTINCT encounter_id
          FROM lab_requests
          WHERE updated_at_sync_tick > :since -- to only include lab requests that recently got attached to the encounters
        ) AS new_labs ON new_labs.encounter_id = encounters.id
        LEFT JOIN locations ON encounters.location_id = locations.id
        LEFT JOIN facilities ON locations.facility_id = facilities.id
      `,
      where: `
        encounters.updated_at_sync_tick > :since -- to include including normal encounters
        OR
        new_labs.encounter_id IS NOT NULL -- to include encounters that got lab requests recently attached to it
      `,
    };
  }

  static async adjustDataPostSyncPush(recordIds: string[]) {
    await dischargeOutpatientEncounters(this.sequelize.models, recordIds);
  }

  static async create(...args: any): Promise<any> {
    const [data, options] = args;
    const { actorId, ...encounterData } = data;
    const encounter = (await super.create(encounterData, options)) as Encounter;

    const { EncounterHistory } = this.sequelize.models;
    await EncounterHistory.createSnapshot(
      encounter,
      {
        // No change_type (NULL) for initial snapshots as these are treated differently in integration reports
        actorId: actorId || encounter.examinerId,
        submittedTime: encounter.startDate,
      },
      options,
    );

    return encounter;
  }

  async addSystemNote(content: string, date: string, user: ModelProperties<User>) {
    return (this as any).createNote({
      noteTypeId: NOTE_TYPES.SYSTEM,
      date,
      content,
      ...(user?.id && { authorId: user?.id }),
    });
  }

  async onDischarge(
    {
      endDate,
      submittedTime,
      systemNote,
      discharge,
    }: {
      endDate: string;
      submittedTime: string;
      systemNote?: string;
      discharge: ModelProperties<Discharge>;
    },
    user: ModelProperties<User>,
  ) {
    const { Discharge } = this.sequelize.models;
    await Discharge.create({
      ...discharge,
      encounterId: this.id,
    });

    await this.addSystemNote(systemNote || 'Discharged patient.', submittedTime, user);
    await this.closeTriage(endDate);
    await this.clearDischargeDrafts();
  }

  /**
   * The discharge has happened, so no clinician's part-finished version of it is live any
   * longer. Clears every draft on the encounter, including other clinicians', and hard-deletes
   * because a draft is working state rather than clinical record worth keeping.
   */
  async clearDischargeDrafts() {
    const { EncounterDischargeDraft } = this.sequelize.models;
    await EncounterDischargeDraft.destroy({
      where: { encounterId: this.id },
      force: true,
    });
  }

  async closeTriage(endDate: string) {
    const { Triage } = this.sequelize.models;
    const triage = await Triage.findOne({
      where: { encounterId: this.id },
    });

    if (!triage) return;
    if (triage.closedTime) return; // already closed

    await triage.update({ closedTime: endDate });
  }

  async update(data: any, user?: any): Promise<any> {
    const { Department, Location, EncounterHistory, ReferenceData, Setting, User } =
      this.sequelize.models;
    // Track change types for encounter history snapshot
    const changeTypes: string[] = [];
    // To collect system note messages describing all changes in this encounter update
    const systemNoteRows: string[] = [];

    const { onChangeForeignKey, onChangeTextColumn } = createChangeRecorders(
      this,
      data,
      systemNoteRows,
      changeTypes,
    );

    const updateEncounter = async () => {
      const additionalChanges: {
        plannedLocationId?: string | null;
        plannedLocationStartTime?: string | null;
      } = {};

      if (data.endDate && !this.endDate) {
        await this.onDischarge(data, user);
      }

      if (data.patientId && data.patientId !== this.patientId) {
        throw new InvalidOperationError("An encounter's patient cannot be changed");
      }
      if (data.plannedLocationId && data.plannedLocationId === this.locationId) {
        throw new InvalidOperationError('Planned location cannot be the same as current location');
      }

      // Handle planned location cancellation (when set to null)
      if (data.plannedLocationId === null) {
        // The automatic timeout doesn't provide a submittedTime, prevents double noting a cancellation
        if (this.plannedLocationId && data.submittedTime) {
          const currentlyPlannedLocation = await Location.findOne({
            where: { id: this.plannedLocationId },
          });
          systemNoteRows.push(`Cancelled planned move to ‘${currentlyPlannedLocation?.name}’`);
        }
        additionalChanges.plannedLocationStartTime = null;
      }

      // Handle new planned location assignment
      if (data.plannedLocationId && data.plannedLocationId !== this.plannedLocationId) {
        const { Location } = this.sequelize.models;
        const oldLocation = await Location.findOne({
          where: { id: this.locationId },
          include: 'locationGroup',
        });
        const newLocation = await Location.findOne({
          where: { id: data.plannedLocationId },
          include: 'locationGroup',
        });
        if (!newLocation) {
          throw new InvalidOperationError('Invalid location specified');
        }

        systemNoteRows.push(
          `Added a planned location change from ‘${Location.formatFullLocationName(oldLocation!)}’ to ‘${Location.formatFullLocationName(newLocation)}’`,
        );

        additionalChanges.plannedLocationStartTime = data.submittedTime;
      }

      // Handle diet changes (many-to-many relationship, so handled separately)
      const generateDietString = (diets: ReferenceData[]) => {
        return diets.map((diet: ReferenceData) => diet.name).join(', ') || '-';
      };
      const oldDiets = await (this as any).getDiets();
      const oldDietIds = oldDiets.map((diet: ReferenceData) => diet.id);
      if (data.dietIds && !isEqual(oldDietIds, JSON.parse(data.dietIds))) {
        const newDietIds = JSON.parse(data.dietIds);
        const newDiets = await ReferenceData.findAll({
          where: { id: { [Op.in]: newDietIds } },
        });
        systemNoteRows.push(
          `Changed diet from ‘${generateDietString(oldDiets)}’ to ‘${generateDietString(newDiets)}’`,
        );
      }

      await onChangeForeignKey({
        columnName: 'locationId',
        noteLabel: 'location',
        model: Location,
        sequelizeOptions: {
          include: ['locationGroup'],
        },
        accessor: Location.formatFullLocationName,
        changeType: EncounterChangeType.Location,
        onChange: async () => {
          // When we move to a new location, clear the planned location move
          additionalChanges.plannedLocationId = null;
          additionalChanges.plannedLocationStartTime = null;
        },
      });
      await onChangeTextColumn({
        columnName: 'encounterType',
        noteLabel: 'encounter type',
        formatText: capitalize,
        changeType: EncounterChangeType.EncounterType,
        onChange: async () => {
          await this.closeTriage(data.submittedTime);
        },
      });
      await onChangeForeignKey({
        columnName: 'departmentId',
        noteLabel: 'department',
        model: Department,
        changeType: EncounterChangeType.Department,
      });
      await onChangeForeignKey({
        columnName: 'examinerId',
        noteLabel: 'supervising clinician',
        model: User,
        accessor: (record: any) => record?.displayName ?? '-',
        changeType: EncounterChangeType.Examiner,
      });

      const { formatShort, formatShortDateTime } = getStoredNoteDateFormatters(Setting);

      // Start date is referred to differently in the UI based on the encounter type
      const encounterType = data.encounterType ?? this.encounterType;
      await onChangeTextColumn({
        columnName: 'startDate',
        noteLabel:
          encounterType === ENCOUNTER_TYPES.ADMISSION ? 'admission date & time' : 'date & time',
        formatText: date => (date ? formatShortDateTime(date) : '-'),
      });

      await onChangeTextColumn({
        columnName: 'estimatedEndDate',
        noteLabel: 'estimated discharge date',
        formatText: date => (date ? formatShort(date) : '-'),
      });
      await onChangeTextColumn({
        columnName: 'plannedAdmissionDate',
        noteLabel: 'planned admission date',
        formatText: date => (date ? formatShort(date) : '-'),
      });
      await onChangeForeignKey({
        columnName: 'patientBillingTypeId',
        noteLabel: 'patient type',
        model: ReferenceData,
      });
      await onChangeForeignKey({
        columnName: 'referralSourceId',
        noteLabel: 'referral source',
        model: ReferenceData,
      });
      await onChangeTextColumn({
        columnName: 'reasonForEncounter',
        noteLabel: 'reason for encounter',
      });

      const { submittedTime, skipSystemNotes, ...encounterData } = data;
      const updatedEncounter = await super.update({ ...encounterData, ...additionalChanges }, user);

      // Create snapshot with array of change types
      if (changeTypes.length > 0) {
        await EncounterHistory.createSnapshot(updatedEncounter, {
          actorId: user?.id,
          changeType: changeTypes,
          submittedTime,
        });
      }

      if (!skipSystemNotes && systemNoteRows.length > 0) {
        const formattedSystemNote = systemNoteRows.map(row => `• ${row}`).join('\n');
        await this.addSystemNote(
          formattedSystemNote,
          submittedTime || getCurrentDateTimeString(),
          user,
        );
      }

      return updatedEncounter;
    };

    if (this.sequelize.isInsideTransaction()) {
      return updateEncounter();
    }

    // If the update is not already in a transaction, wrap it in one
    // Having nested transactions can cause bugs in postgres so only conditionally wrap
    return this.sequelize.transaction(async () => {
      return await updateEncounter();
    });
  }
}
