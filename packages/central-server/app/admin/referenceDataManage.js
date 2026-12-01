import express from 'express';
import asyncHandler from 'express-async-handler';
import { Op, UniqueConstraintError } from 'sequelize';
import {
  getImportablePermissionNoun,
  LAB_TEST_TYPE_VISIBILITY_STATUSES,
  MANAGEABLE_REFERENCE_DATA_TYPES,
  OTHER_REFERENCE_TYPES,
  SEARCHABLE_COLUMN_TYPES,
  VISIBILITY_STATUSES,
} from '@tamanu/constants';
import { DatabaseDuplicateError, InvalidOperationError } from '@tamanu/errors';
import { likePattern } from '@tamanu/utils/likePattern';
import {
  getModelForType,
  getColumnsForModel,
  getDetailAssociation,
  getDetailModel,
  assertValidType,
  assertValidEnumValues,
  assertNotSystemStatus,
  assertNotSystemRecord,
  assertNotReservedLocationCode,
  assertValidIdAndCode,
  assertValidDetail,
  splitWritableData,
  pickDetailValues,
  createMultiSelectRecords,
  attachRelationBackedValues,
  applyRelationBackedWrite,
} from './referenceDataManageUtils';

export const referenceDataManageRouter = express.Router();

// Types with their own table are guarded by their own permission noun, exactly as they are on
// import and export. The permission check has to come before assertValidType — an endpoint that
// answers before checking permission is rejected outright — so an unrecognised type falls back to
// the generic noun and assertValidType rejects it a line later.
const getPermissionNoun = referenceDataType =>
  MANAGEABLE_REFERENCE_DATA_TYPES.includes(referenceDataType)
    ? getImportablePermissionNoun(referenceDataType)
    : 'ReferenceData';

referenceDataManageRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const { referenceDataType, ...rawData } = req.body;

    req.checkPermission('create', getPermissionNoun(referenceDataType));
    assertValidType(referenceDataType);

    const { model, typeFilter } = getModelForType(req.store.models, referenceDataType);
    const detailModel = getDetailModel(req.store.models, referenceDataType);
    const columns = await getColumnsForModel(model, referenceDataType, detailModel);
    const { base, detail } = splitWritableData(columns, rawData, false);
    assertValidEnumValues(columns, { ...base, ...detail });
    assertNotSystemStatus({ ...base, ...detail });
    assertNotReservedLocationCode(referenceDataType, { ...base, ...detail });
    assertValidIdAndCode({ ...base, ...detail });
    await assertValidDetail(req.store.models, referenceDataType, detail);

    try {
      if (columns.some(c => c.multiSelect)) {
        const records = await createMultiSelectRecords(model, columns, base, typeFilter);
        return res.send(records);
      }

      const { record, detailRecord } = await model.sequelize.transaction(async () => {
        const created = await model.create({ ...typeFilter, ...base });
        await applyRelationBackedWrite(req.store.models, referenceDataType, created.id, rawData);
        return {
          record: created,
          detailRecord: detailModel
            ? await detailModel.create({ ...detail, referenceDataId: created.id })
            : null,
        };
      });
      res.send({ ...record.forResponse(), ...pickDetailValues(columns, detailRecord) });
    } catch (err) {
      if (err instanceof UniqueConstraintError) {
        const field = err.errors?.[0]?.path ?? 'field';
        const value = err.errors?.[0]?.value ?? '';
        throw new DatabaseDuplicateError(`A record with ${field} "${value}" already exists`);
      }
      throw err;
    }
  }),
);

referenceDataManageRouter.put(
  '/:id',
  asyncHandler(async (req, res) => {
    const { referenceDataType, ...rawData } = req.body;
    const { id } = req.params;

    req.checkPermission('write', getPermissionNoun(referenceDataType));
    assertValidType(referenceDataType);

    const { model, typeFilter } = getModelForType(req.store.models, referenceDataType);
    const record = await model.findOne({ where: { id, ...typeFilter } });

    if (!record) {
      throw new InvalidOperationError(`Record with id "${id}" not found`);
    }
    assertNotSystemRecord(record);

    const detailModel = getDetailModel(req.store.models, referenceDataType);
    const columns = await getColumnsForModel(model, referenceDataType, detailModel);
    const { base, detail } = splitWritableData(columns, rawData, true);
    assertValidEnumValues(columns, { ...base, ...detail });
    assertNotSystemStatus({ ...base, ...detail });
    assertNotReservedLocationCode(referenceDataType, { ...base, ...detail }, record);
    assertValidIdAndCode({ ...base, ...detail }, record);
    await assertValidDetail(req.store.models, referenceDataType, detail, record.id);

    let detailRecord = null;
    await model.sequelize.transaction(async () => {
      await record.update(base);
      await applyRelationBackedWrite(req.store.models, referenceDataType, record.id, rawData);
      if (detailModel) {
        [detailRecord] = await detailModel.findOrCreate({
          where: { referenceDataId: record.id },
          defaults: { ...detail, referenceDataId: record.id },
        });
        await detailRecord.update(detail);
      }
    });
    res.send({ ...record.forResponse(), ...pickDetailValues(columns, detailRecord) });
  }),
);

referenceDataManageRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    // Only reference data relations are deletable from here, so the noun is fixed.
    req.checkPermission('write', 'ReferenceDataRelation');

    const { id } = req.params;
    const { ReferenceDataRelation } = req.store.models;
    const record = await ReferenceDataRelation.findByPk(id);

    if (!record) {
      throw new InvalidOperationError(`Reference data relation with id "${id}" not found`);
    }

    await record.destroy();
    res.send({});
  }),
);

referenceDataManageRouter.get(
  '/columns',
  asyncHandler(async (req, res) => {
    const { referenceDataType } = req.query;
    req.checkPermission('list', getPermissionNoun(referenceDataType));
    assertValidType(referenceDataType);
    const { model } = getModelForType(req.store.models, referenceDataType);
    const detailModel = getDetailModel(req.store.models, referenceDataType);
    res.send(await getColumnsForModel(model, referenceDataType, detailModel));
  }),
);

referenceDataManageRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const {
      query: {
        referenceDataType,
        page = 0,
        rowsPerPage = 10,
        orderBy = 'createdAt',
        order = 'ASC',
        ...filters
      },
    } = req;

    req.checkPermission('list', getPermissionNoun(referenceDataType));
    assertValidType(referenceDataType);

    const { model, typeFilter } = getModelForType(req.store.models, referenceDataType);
    const detailModel = getDetailModel(req.store.models, referenceDataType);
    const detailAssociation = getDetailAssociation(referenceDataType);
    const columns = await getColumnsForModel(model, referenceDataType, detailModel);

    // Relation-backed columns aren't real columns on the model, so they can't be searched or
    // ordered by the generic query below; they're populated after the fact (see attachRelationBackedValues).
    const relationBackedKeys = new Set(columns.filter(c => c.isRelationBacked).map(c => c.key));

    // Read-only companion columns that surface each FK's associated name (see getColumnsForModel).
    // The list query eager-loads those associations so the name can be displayed in the row.
    const fkNameColumns = columns.filter(c => c.isFkName && !c.detail);
    const fkNameByKey = new Map(fkNameColumns.map(c => [c.key, c]));
    const include = fkNameColumns.map(c => ({
      association: c.key,
      attributes: ['id', 'name'],
      required: false,
    }));

    // Build search filters from query params. Detail columns are shown in the table, so they're
    // filtered on too, but they live on the joined table rather than on this model and so collect
    // into their own where (applied to the include below).
    const searchWhere = {};
    const detailWhere = {};
    const isSearchable = c =>
      SEARCHABLE_COLUMN_TYPES.includes(c.type) || c.suggesterEndpoint || c.enumValues;
    const searchableKeys = new Set(
      columns.filter(c => !c.detail && isSearchable(c)).map(c => c.key),
    );
    // Every detail column is a real column on the detail table — getColumnsForModel drops the
    // synthetic ones — so each can be named in a where on the join.
    const detailSearchableKeys = new Set(
      columns.filter(c => c.detail && isSearchable(c)).map(c => c.key),
    );

    const normalizedOrder = order.toUpperCase();
    if (!['ASC', 'DESC'].includes(normalizedOrder)) {
      throw new InvalidOperationError(`Invalid order value: ${order}`);
    }

    const validOrderByColumns = new Set(
      Object.keys(model.rawAttributes ?? {}).filter(key => key !== 'deletedAt'),
    );
    if (!validOrderByColumns.has(orderBy)) {
      throw new InvalidOperationError(`Invalid orderBy value: ${orderBy}`);
    }

    const EXACT_MATCH_TYPES = new Set(['INTEGER', 'FLOAT', 'DOUBLE', 'DECIMAL', 'REAL', 'BOOLEAN']);
    const exactMatchKeys = new Set(
      columns
        .filter(c => c.suggesterEndpoint || c.enumValues || EXACT_MATCH_TYPES.has(c.type))
        .map(c => c.key),
    );

    for (const [key, value] of Object.entries(filters)) {
      if (!value) continue;
      if (relationBackedKeys.has(key)) continue;
      if (key === 'availableFacilities') {
        const facilityIds = Array.isArray(value) ? value : value.split(',');
        searchWhere.availableFacilities = { [Op.contains]: facilityIds };
        continue;
      }
      if (key === 'visibilityStatus') {
        searchWhere.visibilityStatus = value.split(',');
        continue;
      }
      const fkNameCol = fkNameByKey.get(key);
      if (fkNameCol) {
        // search the associated record's name, not a column on this model
        searchWhere[`$${fkNameCol.key}.name$`] = { [Op.iLike]: likePattern`%${value}%` };
        continue;
      }
      const match = exactMatchKeys.has(key) ? value : { [Op.iLike]: likePattern`%${value}%` };
      // a key the base record can be searched by is the base record's; detail gets what's left
      if (searchableKeys.has(key)) {
        searchWhere[key] = match;
      } else if (detailSearchableKeys.has(key)) {
        detailWhere[key] = match;
      }
    }

    if (detailAssociation) {
      // `required` turns the join inner, dropping records with no detail row — which is what
      // filtering on a detail value means. Unfiltered, it stays a left join so every record shows.
      const hasDetailFilter = Object.keys(detailWhere).length > 0;
      include.push({
        association: detailAssociation,
        required: hasDetailFilter,
        ...(hasDetailFilter && { where: detailWhere }),
      });
    }

    // Default to current records when model has visibilityStatus and no filter was sent.
    // Lab test types also surface panelOnly and reflexTest so they can be managed here (they can't
    // be ordered, but their integration codes still need editing).
    const hasVisibilityStatus = columns.some(c => c.key === 'visibilityStatus');
    if (hasVisibilityStatus && !searchWhere.visibilityStatus) {
      searchWhere.visibilityStatus =
        referenceDataType === OTHER_REFERENCE_TYPES.LAB_TEST_TYPE
          ? [
              VISIBILITY_STATUSES.CURRENT,
              LAB_TEST_TYPE_VISIBILITY_STATUSES.PANEL_ONLY,
              LAB_TEST_TYPE_VISIBILITY_STATUSES.REFLEX_TEST,
            ]
          : VISIBILITY_STATUSES.CURRENT;
    }

    // system-managed records are never listed, whatever the filter asks for
    if (hasVisibilityStatus) {
      const requested = [searchWhere.visibilityStatus].flat();
      searchWhere.visibilityStatus = requested.filter(s => s !== VISIBILITY_STATUSES.SYSTEM);
    }
    const where = { ...typeFilter, ...searchWhere };

    // count() only needs the joins a filter actually references — an FK's name, or a detail
    // column; the rest are display-only and would add pointless LEFT JOINs to the count query.
    // findAll keeps them all so every companion column can be populated in the response.
    const countInclude = include.filter(
      entry =>
        entry.where ||
        Object.prototype.hasOwnProperty.call(searchWhere, `$${entry.association}.name$`),
    );

    const count = await model.count({ where, include: countInclude });
    const data = await model.findAll({
      where,
      include,
      order: [
        [orderBy, normalizedOrder],
        ['id', 'ASC'],
      ],
      limit: Number(rowsPerPage),
      offset: Number(page) * Number(rowsPerPage),
    });

    const rows = data.map(record => {
      const row = record.forResponse();
      for (const c of fkNameColumns) {
        row[c.key] = record[c.key]?.name ?? null;
      }
      if (detailAssociation) {
        Object.assign(row, pickDetailValues(columns, record[detailAssociation]));
        delete row[detailAssociation];
      }
      return row;
    });
    await attachRelationBackedValues(req.store.models, referenceDataType, rows);

    res.send({ count, data: rows });
  }),
);
