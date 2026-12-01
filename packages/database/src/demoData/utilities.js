import Chance from 'chance';
import { Op } from 'sequelize';
import { VISIBILITY_STATUSES } from '@tamanu/constants';

const HOUR = 1000 * 60 * 60;
const DAY = HOUR * 24;
export const TIME_INTERVALS = {
  HOUR,
  DAY,
};

const chance = new Chance();

export const randomDate = (minDaysAgo = 1, maxDaysAgo = 365) => {
  const ago = chance.natural({ min: DAY * minDaysAgo, max: DAY * maxDaysAgo });
  return new Date(Date.now() - ago);
};

// A system location (such as a facility's pre-admission placeholder) holds nothing but what the
// system puts there, so it is never picked at random
const randomPickWhere = modelName =>
  modelName === 'Location'
    ? { visibilityStatus: { [Op.ne]: VISIBILITY_STATUSES.SYSTEM } }
    : undefined;

export const randomRecord = (models, modelName) =>
  models[modelName].findOne({
    where: randomPickWhere(modelName),
    order: models.ReferenceData.sequelize.random(),
  });

export const randomRecords = (models, modelName, count) =>
  models[modelName].findAll({
    where: randomPickWhere(modelName),
    order: models.ReferenceData.sequelize.random(),
    limit: count,
  });

export const randomRecordId = async (models, modelName) => {
  const obj = await randomRecord(models, modelName);
  return (obj || {}).id || null;
};

const makeId = (s) =>
  s
    .trim()
    .replace(/\s/g, '-')
    .replace(/[^\w-]/g, '')
    .toLowerCase();

const split = (s) =>
  s
    .split(/[\r\n]+/g)
    .map((x) => x.trim())
    .filter((x) => x);

export const splitIds = (ids) => split(ids).map((s) => ({ id: makeId(s), name: s }));
