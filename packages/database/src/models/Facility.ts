import { DataTypes, type CreateOptions } from 'sequelize';
import {
  getPreAdmissionLocationCode,
  getPreAdmissionLocationId,
  PRE_ADMISSION_LOCATION_NAME,
  SENSITIVE_NETWORK_IS_FIXED_MESSAGE,
  SYNC_DIRECTIONS,
  VISIBILITY_STATUSES,
} from '@tamanu/constants';
import { InvalidOperationError } from '@tamanu/errors';
import { Model } from './Model';
import type { InitOptions, Models } from '../types/model';

export class Facility extends Model {
  declare id: string;
  declare code: string;
  declare name: string;
  declare email?: string;
  declare contactNumber?: string;
  declare streetAddress?: string;
  declare cityTown?: string;
  declare division?: string;
  declare type?: string;
  declare visibilityStatus: string;
  declare sensitiveNetworkId?: string;
  declare catchmentId?: string;

  static initModel({ primaryKey, ...options }: InitOptions) {
    super.init(
      {
        id: primaryKey,
        code: {
          type: DataTypes.STRING,
          allowNull: false,
        },
        name: {
          type: DataTypes.STRING,
          allowNull: false,
        },
        email: DataTypes.STRING,
        contactNumber: DataTypes.STRING,
        streetAddress: DataTypes.STRING,
        cityTown: DataTypes.STRING,
        division: DataTypes.STRING,
        type: DataTypes.STRING,
        visibilityStatus: {
          type: DataTypes.TEXT,
          defaultValue: VISIBILITY_STATUSES.CURRENT,
        },
      },
      {
        ...options,
        syncDirection: SYNC_DIRECTIONS.PULL_FROM_CENTRAL,
        indexes: [
          { unique: true, fields: ['code'] },
          { unique: true, fields: ['name'] },
        ],
      },
    );

    // Every facility gets a hidden placeholder location to hold its pre-admissions. Incoming sync
    // writes with hooks off, so facility servers receive it by sync instead of creating their own.
    // Raw and idempotent so a repeat or a race is a no-op. It runs in the create's own transaction,
    // which findOrCreate and an explicitly passed transaction hold outside CLS.
    // spec: specs/encounters/pre-admission.md
    this.addHook('afterCreate', async (facility: Facility, options: CreateOptions) => {
      await facility.sequelize!.query(
        `
          INSERT INTO locations (id, code, name, facility_id, location_group_id, max_occupancy, visibility_status)
          VALUES (:id, :code, :name, :facilityId, NULL, NULL, :visibilityStatus)
          ON CONFLICT (id) DO NOTHING
        `,
        {
          replacements: {
            id: getPreAdmissionLocationId(facility.id),
            code: getPreAdmissionLocationCode(facility.id),
            name: PRE_ADMISSION_LOCATION_NAME,
            facilityId: facility.id,
            visibilityStatus: VISIBILITY_STATUSES.SYSTEM,
          },
          transaction: options.transaction,
        },
      );
    });

    // Incoming sync writes with hooks off, so a facility server still applies whatever central sends.
    // spec: specs/sync/sensitive-networks.md
    this.addHook('beforeUpdate', (facility: Facility) => {
      if (!facility.changed('sensitiveNetworkId')) return;
      const previousNetworkId = facility.previous('sensitiveNetworkId');
      // A blank form field means "no network", the same as the stored null.
      if ((facility.sensitiveNetworkId || null) === (previousNetworkId || null)) {
        facility.set('sensitiveNetworkId', previousNetworkId);
        return;
      }
      throw new InvalidOperationError(
        `${SENSITIVE_NETWORK_IS_FIXED_MESSAGE} (facility ${facility.code ?? facility.id})`,
      );
    });
  }

  static initRelations(models: Models) {
    this.hasMany(models.Department, {
      foreignKey: 'facilityId',
    });
    this.hasMany(models.Location, {
      foreignKey: 'facilityId',
    });
    this.hasMany(models.UserFacility, {
      foreignKey: 'facilityId',
    });
    this.hasMany(models.PatientBirthData, {
      foreignKey: 'birthFacilityId',
    });
    this.hasMany(models.PatientProgramRegistration, {
      foreignKey: 'registeringFacilityId',
    });
    this.hasMany(models.PatientProgramRegistration, {
      foreignKey: 'facilityId',
    });

    this.belongsTo(models.ReferenceData, {
      foreignKey: 'catchmentId',
      as: 'catchment',
    });

    // A facility is sensitive exactly when this is set.
    this.belongsTo(models.SensitiveNetwork, {
      foreignKey: 'sensitiveNetworkId',
      as: 'sensitiveNetwork',
    });

    this.belongsToMany(models.User, {
      through: 'UserFacility',
    });

    this.belongsToMany(models.Patient, {
      through: 'PatientFacility',
      as: 'markedForSyncPatients',
    });
  }

  static buildSyncFilter() {
    return null; // syncs everywhere
  }

  static async buildSyncLookupQueryDetails() {
    return null; // syncs everywhere
  }
}
