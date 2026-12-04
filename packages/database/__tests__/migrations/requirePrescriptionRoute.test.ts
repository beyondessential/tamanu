import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { DRUG_ROUTES } from '@tamanu/constants';
import { FACT_CURRENT_SYNC_TICK } from '@tamanu/constants/facts';
import { fake } from '@tamanu/fake-data/fake';

import { closeDatabase, createTestDatabase } from '../utilities';
import { down, up } from '../../src/migrations/1796128066625-requirePrescriptionRoute';

describe('requirePrescriptionRoute migration', () => {
  let models;
  let sequelize;

  const queryInterface = () => sequelize.getQueryInterface();

  const isRouteNullable = async () => {
    const [[{ isNullable }]] = await sequelize.query(
      `SELECT is_nullable AS "isNullable" FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'prescriptions' AND column_name = 'route'`,
    );
    return isNullable === 'YES';
  };

  // bulkCreate skips model validation, the same way a direct database write does
  const createPrescriptionWithoutRoute = async () => {
    const [prescription] = await models.Prescription.bulkCreate(
      [fake(models.Prescription, { route: null })],
      { hooks: false },
    );
    return prescription;
  };

  beforeAll(async () => {
    ({ models, sequelize } = await createTestDatabase());
    await models.LocalSystemFact.set(FACT_CURRENT_SYNC_TICK, '42');
  });

  afterAll(async () => {
    await closeDatabase();
  });

  beforeEach(async () => {
    await down(queryInterface());
  });

  afterEach(async () => {
    await models.Prescription.destroy({ where: {}, force: true });
    if (await isRouteNullable()) await up(queryInterface());
  });

  it('makes the route required when every prescription has one', async () => {
    await models.Prescription.create(fake(models.Prescription, { route: DRUG_ROUTES.oral }));

    await up(queryInterface());

    expect(await isRouteNullable()).toBe(false);
  });

  it('stops with a message saying to fix the data when a prescription has no route', async () => {
    await createPrescriptionWithoutRoute();

    await expect(up(queryInterface())).rejects.toThrow(
      'Cannot make prescriptions.route required: 1 prescription(s) have no route',
    );
    expect(await isRouteNullable()).toBe(true);
  });

  it('counts soft-deleted prescriptions too', async () => {
    const prescription = await createPrescriptionWithoutRoute();
    await prescription.destroy();

    await expect(up(queryInterface())).rejects.toThrow('1 prescription(s) have no route');
  });

  it('rejects a prescription without a route once applied', async () => {
    await up(queryInterface());

    await expect(createPrescriptionWithoutRoute()).rejects.toThrow(/null value in column "route"/);
  });
});
