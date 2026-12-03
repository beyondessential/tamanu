import express from 'express';
import asyncHandler from 'express-async-handler';
import {
  VISIBILITY_STATUSES,
  LOCATION_BOOKABLE_VIEW,
  isPreAdmissionLocationCode,
  isPreAdmissionLocationId,
} from '@tamanu/constants';
import { InvalidOperationError } from '@tamanu/errors';
import { simpleGet, simplePost, simplePut } from '@tamanu/shared/utils/crudHelpers';
import { Op } from 'sequelize';

export const location = express.Router();

const EDITABLE_FIELDS = ['code', 'locationGroupId', 'maxOccupancy', 'name', 'visibilityStatus'];

// System locations, such as a facility's pre-admission placeholder, are managed from central.
// A reserved code is refused only when it is being set or changed, so an existing ordinary
// location that already has one can still be edited.
const assertNotSystemLocation = (existingLocation, body) => {
  const id = existingLocation?.id ?? body.id;
  if (
    isPreAdmissionLocationId(id) ||
    (isPreAdmissionLocationCode(body.code) && body.code !== existingLocation?.code) ||
    existingLocation?.visibilityStatus === VISIBILITY_STATUSES.SYSTEM ||
    body.visibilityStatus === VISIBILITY_STATUSES.SYSTEM
  ) {
    throw new InvalidOperationError('System locations cannot be created or changed here');
  }
};

// Permission is checked first, so a user without it is told so rather than what kind of location
// they asked about
const refuseSystemLocationUpdate = asyncHandler(async (req, res, next) => {
  req.checkPermission('read', 'Location');
  const existingLocation = await req.models.Location.findByPk(req.params.id);
  if (existingLocation) req.checkPermission('write', existingLocation);
  assertNotSystemLocation(existingLocation ?? { id: req.params.id }, req.body);
  next();
});

const refuseSystemLocationCreate = (req, res, next) => {
  req.checkPermission('create', 'Location');
  assertNotSystemLocation(null, req.body);
  next();
};

location.get('/:id', simpleGet('Location'));
location.put(
  '/:id',
  refuseSystemLocationUpdate,
  simplePut('Location', { allowedFields: EDITABLE_FIELDS }),
);
location.post(
  '/',
  refuseSystemLocationCreate,
  simplePost('Location', { allowedFields: [...EDITABLE_FIELDS, 'facilityId', 'id'] }),
);
location.get(
  '/',
  asyncHandler(async (req, res) => {
    req.checkPermission('list', 'Location');
    const {
      models: { LocationGroup },
      query: { isBookable, locationGroupIds },
    } = req;
    const { facilityId } = req.query;

    const bookableWhereClause = [
      LOCATION_BOOKABLE_VIEW.DAILY,
      LOCATION_BOOKABLE_VIEW.WEEKLY,
    ].includes(isBookable)
      ? {
          isBookable: {
            [Op.in]: [LOCATION_BOOKABLE_VIEW.ALL, isBookable],
          },
        }
      : null;

    const locations = await req.models.Location.findAll({
      where: {
        facilityId,
        visibilityStatus: VISIBILITY_STATUSES.CURRENT,
      },
      include: [
        {
          required: true,
          model: LocationGroup,
          as: 'locationGroup',
          where: {
            visibilityStatus: VISIBILITY_STATUSES.CURRENT,
            ...bookableWhereClause,
            ...(locationGroupIds ? { id: { [Op.in]: locationGroupIds } } : null),
          },
        },
      ],
      order: [
        ['locationGroup', 'name', 'ASC'],
        ['name', 'ASC'],
      ],
    });
    res.send(locations);
  }),
);
