import { Op } from 'sequelize';
import { upperFirst } from 'es-toolkit/compat';
import {
  ADMINISTRATION_FREQUENCIES,
  DRUG_LIMIT_FIELDS,
  DRUG_ROUTE_VALUES,
  DRUG_UNIT_VALUES,
  MANAGEABLE_REFERENCE_DATA_TYPES,
  MEDICATION_DURATION_UNITS,
  OTHER_REFERENCE_TYPES,
  REFERENCE_DATA_RELATION_TYPES,
  REFERENCE_TYPE_VALUES,
  REFERENCE_TYPES,
  SAFE_CODE_ERROR_MESSAGE,
  SAFE_CODE_REGEX,
  SAFE_ID_ERROR_MESSAGE,
  SAFE_ID_REGEX,
  SUGGESTER_ENDPOINTS,
  TASK_FREQUENCY_UNIT,
  VISIBILITY_STATUSES,
  isPreAdmissionLocationCode,
} from '@tamanu/constants';
import { DatabaseDuplicateError, InvalidOperationError } from '@tamanu/errors';
import { getTemplateDoseLimitError, validateDrugLimits } from '@tamanu/shared/utils/medication';

// Some reference data types have a value stored as a ReferenceDataRelation (parent = this record,
// child = another reference-data record) rather than a column. The manage UI surfaces it as a
// synthetic suggester column (idKey, writable) plus a read-only name column (nameKey) for the
// table; getColumnsForModel injects those, and the list/create/edit handlers translate between the
// column and the relation. Currently just lab test category's default specimen type.
export const RELATION_BACKED_COLUMNS = {
  [REFERENCE_TYPES.LAB_TEST_CATEGORY]: {
    idKey: 'defaultSpecimenTypeId',
    nameKey: 'defaultSpecimenType',
    relationType: REFERENCE_DATA_RELATION_TYPES.DEFAULT_SPECIMEN_TYPE,
    suggesterEndpoint: 'specimenType',
  },
};

// Reference types whose record is split across two tables: the reference_data row and a detail row
// keyed by reference_data_id. Both halves are managed as one record here.
const DETAIL_ASSOCIATIONS = {
  [REFERENCE_TYPES.DRUG]: 'referenceDrug',
  [REFERENCE_TYPES.TASK_TEMPLATE]: 'taskTemplate',
  [REFERENCE_TYPES.MEDICATION_TEMPLATE]: 'medicationTemplate',
};

// Owned by the association, never edited as a field.
const DETAIL_INTERNAL_COLUMNS = new Set(['id', 'referenceDataId']);

export const getDetailAssociation = type => DETAIL_ASSOCIATIONS[type] ?? null;

export const getDetailModel = (models, type) => {
  const association = getDetailAssociation(type);
  return association ? models.ReferenceData.associations[association]?.target ?? null : null;
};

export const getModelForType = (models, type) => {
  if (REFERENCE_TYPE_VALUES.includes(type)) {
    return { model: models.ReferenceData, typeFilter: { type } };
  }
  // For all other types (OTHER_REFERENCE_TYPES, clinical, system), resolve via upperFirst
  const modelName = upperFirst(type);
  const model = models[modelName];
  if (!model) {
    throw new InvalidOperationError(`No model found for type: ${type}`);
  }
  return { model, typeFilter: {} };
};

// Columns hidden from the admin UI.
// true = hidden for all models, Set = hidden only for those models.
export const HIDDEN_COLUMNS = {
  createdAt: true,
  updatedAt: true,
  deletedAt: true,
  updatedAtSyncTick: true,
  type: new Set(['ReferenceData']),
};

const isColumnHidden = (key, modelName) => {
  const rule = HIDDEN_COLUMNS[key];
  if (rule === true) return true;
  if (rule instanceof Set) return rule.has(modelName);
  return false;
};

// Fields that are read-only only on edit
const READONLY_ON_EDIT_COLUMNS = /** @type {const} */ (new Set(['id']));

// Fields that are always read-only (hidden from form) for specific models
const READONLY_COLUMNS = {
  id: new Set(['ReferenceDataRelation']),
};

// Columns the product constrains to a constant but stores as a plain string, so the enum never
// reaches us from the schema. Keyed by "ModelName.column".
// `enumName` names the registered labels constant, so the form can render translated options.
// `ADMINISTRATION_FREQUENCIES` has no registered labels object, and its values are already
// sentences, so it ships values alone.
const ENUM_VALUE_OVERRIDES = {
  'ReferenceDrug.route': { values: DRUG_ROUTE_VALUES, enumName: 'DRUG_ROUTE_LABELS' },
  'ReferenceDrug.dosingUnit': { values: DRUG_UNIT_VALUES, enumName: 'DRUG_UNIT_LABELS' },
  'ReferenceDrug.dispensingUnit': { values: DRUG_UNIT_VALUES, enumName: 'DRUG_UNIT_LABELS' },
  'ReferenceMedicationTemplate.route': { values: DRUG_ROUTE_VALUES, enumName: 'DRUG_ROUTE_LABELS' },
  'ReferenceMedicationTemplate.dosingUnit': {
    values: DRUG_UNIT_VALUES,
    enumName: 'DRUG_UNIT_LABELS',
  },
  'ReferenceMedicationTemplate.frequency': { values: Object.values(ADMINISTRATION_FREQUENCIES) },
  'ReferenceMedicationTemplate.durationUnit': {
    values: Object.values(MEDICATION_DURATION_UNITS),
    enumName: 'MEDICATION_DURATION_UNITS_LABELS',
  },
  'TaskTemplate.frequencyUnit': {
    values: Object.values(TASK_FREQUENCY_UNIT),
    enumName: 'TASK_FREQUENCY_UNIT_LABELS',
  },
};

// FK columns that should render as multi-select autocomplete instead of single select
const MULTI_SELECT_FK_COLUMNS = new Set(['ReferenceDataRelation.referenceDataId']);

// Explicit overrides for FK columns where the association alias doesn't match the suggester endpoint.
// Keyed by "ModelName.foreignKey" to handle the same FK name on different models.
// Add an entry here when a BelongsTo alias doesn't match the suggester endpoint name.
const FK_ENDPOINT_OVERRIDES = /** @type {const} */ {
  'LabTestType.labTestCategoryId': 'labTestCategory',
  'LabTestPanel.categoryId': 'labTestCategory',
  'PatientFieldDefinition.categoryId': 'patientFieldDefinitionCategory',
  'InvoicePriceListItem.invoiceProductId': 'invoiceProduct',
  'InvoicePriceListItem.invoicePriceListId': 'invoicePriceList',
  'InvoiceInsurancePlanItem.invoiceProductId': 'invoiceProduct',
  'CertifiableVaccine.vaccineId': 'drug',
  'ScheduledVaccine.vaccineId': 'drug',
  'ReferenceDataRelation.referenceDataId': 'referenceData',
  'ReferenceDataRelation.referenceDataParentId': 'referenceData',
};

// Build a map of foreignKey -> suggester endpoint from BelongsTo associations.
// Only allows suggesters for models that are both importable reference data and have a suggester endpoint.
const getForeignKeySuggesters = model => {
  const associations = model.associations ?? {};
  const fkToEndpoint = {};
  for (const assoc of Object.values(associations)) {
    if (assoc.associationType !== 'BelongsTo') {
      continue;
    }
    const overrideKey = `${model.name}.${assoc.foreignKey}`;
    const endpoint = FK_ENDPOINT_OVERRIDES[overrideKey] ?? assoc.as;
    if (SUGGESTER_ENDPOINTS.includes(endpoint)) {
      fkToEndpoint[assoc.foreignKey] = endpoint;
    }
  }
  return fkToEndpoint;
};

// For each BelongsTo FK column that gets a suggester, expose a read-only companion column holding
// the associated record's name, so admins can see and search on the name (the raw FK column shows
// only the id). Keyed by the association alias, and only when the target actually has a `name`.
const getForeignKeyNameColumns = model => {
  const associations = model.associations ?? {};
  const columns = [];
  for (const assoc of Object.values(associations)) {
    if (assoc.associationType !== 'BelongsTo') continue;
    const overrideKey = `${model.name}.${assoc.foreignKey}`;
    const endpoint = FK_ENDPOINT_OVERRIDES[overrideKey] ?? assoc.as;
    if (!SUGGESTER_ENDPOINTS.includes(endpoint)) continue;
    if (!assoc.target?.rawAttributes?.name) continue;
    columns.push({
      key: assoc.as,
      type: 'STRING',
      allowNull: true,
      hasDefault: false,
      readOnly: true, // excluded from the create/edit form, validation and writable data
      isFkName: true,
      fkKey: assoc.foreignKey,
      // lets the search bar render a name-mode autocomplete rather than free text
      suggesterEndpoint: endpoint,
    });
  }
  return columns;
};

const getDbColumnInfo = async model => {
  const tableName = model.getTableName();
  const [results] = await model.sequelize.query(
    `SELECT column_name, is_nullable, column_default
     FROM information_schema.columns
     WHERE table_name = :tableName AND table_schema = 'public'`,
    { replacements: { tableName } },
  );
  return new Map(results.map(row => [row.column_name, row]));
};

const buildColumns = async model => {
  const rawAttributes = model.rawAttributes ?? {};
  const fkSuggesters = getForeignKeySuggesters(model);
  const dbColumns = await getDbColumnInfo(model);

  const baseColumns = Object.entries(rawAttributes)
    .filter(([key]) => !isColumnHidden(key, model.name))
    .map(([key, attr]) => {
      const dbField = attr.field ?? key;
      const dbCol = dbColumns.get(dbField);
      const typeName = attr.type?.constructor?.name ?? 'STRING';
      const col = {
        key,
        type: typeName,
        allowNull: dbCol ? dbCol.is_nullable === 'YES' : attr.allowNull !== false,
        hasDefault: dbCol ? dbCol.column_default != null : attr.defaultValue != null,
        readOnly: READONLY_COLUMNS[key]?.has(model.name) ?? false,
        readOnlyOnEdit: READONLY_ON_EDIT_COLUMNS.has(key),
      };
      const override = ENUM_VALUE_OVERRIDES[`${model.name}.${key}`];
      if (override) {
        col.enumValues = override.values;
        if (override.enumName) col.enumName = override.enumName;
      } else if (typeName === 'ENUM' && attr.type?.values) {
        col.enumValues = attr.type.values;
      }
      if (fkSuggesters[key]) {
        col.suggesterEndpoint = fkSuggesters[key];
        col.readOnlyOnEdit = true;
        if (MULTI_SELECT_FK_COLUMNS.has(`${model.name}.${key}`)) {
          col.multiSelect = true;
        }
      }
      return col;
    });

  // Slot each FK's read-only name column in immediately after its id column.
  const nameColByFk = new Map(getForeignKeyNameColumns(model).map(c => [c.fkKey, c]));
  return baseColumns.flatMap(col => {
    const nameCol = nameColByFk.get(col.key);
    return nameCol ? [col, nameCol] : [col];
  });
};

// The synthetic pair standing in for a relation-backed value: a writable suggester column plus a
// read-only name column for the table.
const getRelationBackedColumns = referenceDataType => {
  const config = RELATION_BACKED_COLUMNS[referenceDataType];
  if (!config) return [];
  return [
    {
      key: config.idKey,
      type: 'STRING',
      allowNull: true,
      hasDefault: false,
      readOnly: false,
      readOnlyOnEdit: false,
      suggesterEndpoint: config.suggesterEndpoint,
      isRelationBacked: true,
    },
    {
      key: config.nameKey,
      type: 'STRING',
      allowNull: true,
      hasDefault: false,
      readOnly: true,
      isRelationBacked: true,
    },
  ];
};

// Populate each row's relation-backed value (child id + child name) from the ReferenceDataRelation,
// so the manage table and edit form can display and edit it. Mutates rows in place.
export const attachRelationBackedValues = async (models, referenceDataType, rows) => {
  const config = RELATION_BACKED_COLUMNS[referenceDataType];
  if (!config || rows.length === 0) return;

  const children = await models.ReferenceDataRelation.getSingleChildByParentIds(
    rows.map(row => row.id),
    config.relationType,
  );
  for (const row of rows) {
    const child = children.get(row.id);
    row[config.idKey] = child?.id ?? null;
    row[config.nameKey] = child?.name ?? null;
  }
};

// Translate a create/edit payload's relation-backed value into an at-most-one ReferenceDataRelation
// (destroy-then-recreate). A blank value clears it. The field is only acted on when present in the
// payload, so a partial update that omits it leaves the existing default untouched (matching how
// omitted columns are left unchanged).
export const applyRelationBackedWrite = async (models, referenceDataType, parentId, rawData) => {
  const config = RELATION_BACKED_COLUMNS[referenceDataType];
  if (!config) return;
  if (!Object.prototype.hasOwnProperty.call(rawData, config.idKey)) return;

  const childId = rawData[config.idKey] || null;
  await models.ReferenceDataRelation.destroy({
    where: {
      referenceDataParentId: parentId,
      type: config.relationType,
      ...(childId ? { referenceDataId: { [Op.ne]: childId } } : {}),
    },
  });

  if (childId) {
    const existing = await models.ReferenceDataRelation.findOne({
      where: { referenceDataParentId: parentId, referenceDataId: childId, type: config.relationType },
      paranoid: false,
    });
    if (existing) {
      if (existing.deletedAt) await existing.restore();
    } else {
      await models.ReferenceDataRelation.create({
        referenceDataParentId: parentId,
        referenceDataId: childId,
        type: config.relationType,
      });
    }
  }
};

export const getColumnsForModel = async (model, referenceDataType, detailModel = null) => {
  const columns = [
    ...(await buildColumns(model)),
    ...getRelationBackedColumns(referenceDataType),
  ];
  if (!detailModel) return columns;

  // Detail columns live on another table, so the list query filters them through the join and
  // cannot sort by them at all. An FK's read-only name companion is dropped: the list query
  // populates those only for the base model, and pickDetailValues can't resolve one, so keeping it
  // would offer a filter the server then ignores.
  const detailColumns = (await buildColumns(detailModel))
    .filter(col => !col.isFkName && !DETAIL_INTERNAL_COLUMNS.has(col.key))
    .map(col => ({ ...col, detail: true }));

  return [...columns, ...detailColumns];
};

export const assertValidEnumValues = (columns, data) => {
  for (const col of columns) {
    if (!col.enumValues) continue;
    const value = data[col.key];
    if (value == null || value === '') continue;
    if (!col.enumValues.includes(value)) {
      throw new InvalidOperationError(
        `Invalid ${col.key} "${value}". Must be one of: ${col.enumValues.join(', ')}.`,
      );
    }
  }
};

// 'system' is reserved for records the system creates, so it can never be written from here.
export const assertNotSystemStatus = data => {
  if (data.visibilityStatus === VISIBILITY_STATUSES.SYSTEM) {
    throw new InvalidOperationError('Cannot set visibilityStatus to "system"');
  }
};

// A facility's pre-admission placeholder location is created with this code, which is unique. Only
// refused when the code is being set or changed (`existing` is the stored record on update), so an
// existing location that already has one can still be edited.
export const assertNotReservedLocationCode = (referenceDataType, data, existing = {}) => {
  if (
    referenceDataType === OTHER_REFERENCE_TYPES.LOCATION &&
    isPreAdmissionLocationCode(data.code) &&
    data.code !== existing.code
  ) {
    throw new InvalidOperationError('Cannot use a code reserved for system-managed locations');
  }
};

// System-managed records are invisible to the Manage tab: refuse as if they did not exist.
export const assertNotSystemRecord = record => {
  if (record.visibilityStatus === VISIBILITY_STATUSES.SYSTEM) {
    throw new InvalidOperationError(`Record with id "${record.id}" not found`);
  }
};

// Apply the importer's BASE id/code character rule at the write boundary too, not just in the web
// form. This matches the importer for the common case, but deliberately does not mirror per-type
// overrides (the manufacturer `ORG-` pattern, or lab test panel dropping the rule) — those stay a
// follow-up, TAM-7206. Only a newly-set value is checked, so re-sending an unchanged value on an
// edit never blocks editing a record whose legacy code the importer never validated. An empty value
// is rejected (id and code are required). `existing` is the stored record on update.
export const assertValidIdAndCode = (data, existing = {}) => {
  const rules = [
    { key: 'id', regex: SAFE_ID_REGEX, message: SAFE_ID_ERROR_MESSAGE },
    { key: 'code', regex: SAFE_CODE_REGEX, message: SAFE_CODE_ERROR_MESSAGE },
  ];
  for (const { key, regex, message } of rules) {
    const value = data[key];
    if (value == null) continue;
    if (value === existing[key]) continue;
    if (!regex.test(value)) {
      throw new InvalidOperationError(message);
    }
  }
};

export const pickDetailValues = (columns, detailRecord) =>
  Object.fromEntries(
    columns.filter(c => c.detail).map(c => [c.key, detailRecord?.[c.key] ?? null]),
  );

export const splitWritableData = (columns, data, isEditMode) => ({
  base: getWritableData(columns.filter(c => !c.detail), data, isEditMode),
  detail: getWritableData(columns.filter(c => c.detail), data, isEditMode),
});

/**
 * spec: DQLIM#configuring-limits
 * A drug's own dose and dispensing quantity limits, by the importer's rules.
 */
const assertValidDrugLimits = drug => {
  const errors = validateDrugLimits(drug);
  if (errors.length > 0) throw new InvalidOperationError(`${errors.join('. ')}.`);
};

/**
 * spec: DQLIM#medication-sets
 * A medication template's dose against its drug's dose limits, by the importer's rules.
 */
const assertTemplateDoseWithinDrugLimits = async (models, template) => {
  if (!template.medicationId) return;
  const referenceDrug = await models.ReferenceDrug.findOne({
    where: { referenceDataId: template.medicationId },
    attributes: DRUG_LIMIT_FIELDS,
  });
  const error = getTemplateDoseLimitError(template, referenceDrug, template.medicationId);
  if (error) throw new InvalidOperationError(error);
};

/**
 * Checks the rules a type's detail values must meet beyond their column types, which only drugs
 * and medication templates have. `recordId` is the record being edited, whose stored detail
 * supplies any value the request leaves out, such as a template's drug, which is fixed once
 * created. It is left out when creating.
 */
export const assertValidDetail = async (models, type, detail, recordId) => {
  if (type !== REFERENCE_TYPES.DRUG && type !== REFERENCE_TYPES.MEDICATION_TEMPLATE) return;

  const stored = recordId
    ? await getDetailModel(models, type).findOne({ where: { referenceDataId: recordId } })
    : null;
  const values = { ...stored?.get({ plain: true }), ...detail };

  if (type === REFERENCE_TYPES.DRUG) {
    assertValidDrugLimits(values);
  } else {
    await assertTemplateDoseWithinDrugLimits(models, values);
  }
};

export const assertValidType = type => {
  if (!type) {
    throw new InvalidOperationError('type is required in request body');
  }

  if (!MANAGEABLE_REFERENCE_DATA_TYPES.includes(type)) {
    throw new InvalidOperationError(`Invalid reference data type: ${type}`);
  }
};

const NUMERIC_COLUMN_TYPES = new Set(['INTEGER', 'FLOAT', 'DOUBLE', 'DECIMAL', 'REAL']);

export const getWritableData = (columns, data, isEditMode) => {
  const isWritable = col =>
    // Relation-backed columns aren't real columns; they're written separately (see
    // applyRelationBackedWrite), so keep them out of the column write set.
    !col.readOnly && !col.isRelationBacked && !(isEditMode && col.readOnlyOnEdit);

  // A text or number input the user cleared submits ''. On insert that means "no value was given",
  // so drop it and let the column default apply. Writing '' would override the default, and a
  // numeric column rejects it outright.
  const shouldUseDefault = col => !isEditMode && col.hasDefault && data[col.key] === '';

  // Otherwise a cleared number means "no value", which Postgres only accepts as null.
  const isBlankNumber = col => NUMERIC_COLUMN_TYPES.has(col.type) && data[col.key] === '';

  const writableData = {};
  for (const col of columns) {
    if (!(col.key in data)) continue;
    if (!isWritable(col)) continue;
    if (shouldUseDefault(col)) continue;
    writableData[col.key] = isBlankNumber(col) ? null : data[col.key];
  }
  return writableData;
};

/**
 * Creates records for multi-select FK columns by expanding array values into individual rows.
 * Restores soft-deleted records if they match; throws if an active row already matches the key.
 * Returns null if no multi-select columns have array values (caller should handle normal create).
 */
export const createMultiSelectRecords = async (model, columns, data, typeFilter) => {
  const multiCol = columns.find(c => c.multiSelect && Array.isArray(data[c.key]));
  if (!multiCol) return null;

  const records = [];
  for (const value of data[multiCol.key]) {
    const rowData = { ...typeFilter, ...data, [multiCol.key]: value };
    const existing = await model.findOne({ where: rowData, paranoid: false });
    if (existing) {
      if (existing.deletedAt) {
        await existing.restore();
        records.push(existing.forResponse());
      } else {
        throw new DatabaseDuplicateError(
          `A ${model.name} record with this combination of fields already exists`,
        );
      }
    } else {
      const record = await model.create(rowData);
      records.push(record.forResponse());
    }
  }
  return records;
};
