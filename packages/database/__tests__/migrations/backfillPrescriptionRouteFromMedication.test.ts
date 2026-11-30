import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { DRUG_ROUTES, REFERENCE_TYPES } from '@tamanu/constants';
import { FACT_CURRENT_SYNC_TICK } from '@tamanu/constants/facts';
import { fake } from '@tamanu/fake-data/fake';

import { closeDatabase, createTestDatabase } from '../utilities';
import { up } from '../../src/migrations/1796041366346-backfillPrescriptionRouteFromMedication';

describe('backfillPrescriptionRouteFromMedication migration', () => {
  let models;
  let sequelize;

  beforeAll(async () => {
    ({ models, sequelize } = await createTestDatabase());
    await models.LocalSystemFact.set(FACT_CURRENT_SYNC_TICK, '42');
  });

  afterAll(async () => {
    await closeDatabase();
  });

  afterEach(async () => {
    await models.Prescription.destroy({ where: {}, force: true });
    await models.ReferenceDrug.destroy({ where: {}, force: true });
    await models.ReferenceData.destroy({ where: {}, force: true });
  });

  const createDrug = async ({ route, deletedAt = null }) => {
    const drug = await models.ReferenceData.create(
      fake(models.ReferenceData, { type: REFERENCE_TYPES.DRUG }),
    );
    const referenceDrug = await models.ReferenceDrug.create(
      fake(models.ReferenceDrug, { referenceDataId: drug.id, route }),
    );
    if (deletedAt) await referenceDrug.destroy();
    return drug;
  };

  // bulkCreate rather than create: the model marks route allowNull: false, which is exactly the
  // claim these rows break, and bulkCreate doesn't validate — the same way the imported rows landed
  const createPrescriptionWithoutRoute = async medicationId => {
    const [prescription] = await models.Prescription.bulkCreate(
      [fake(models.Prescription, { medicationId, route: null })],
      { hooks: false },
    );
    return prescription;
  };

  const runUp = () => up(sequelize.getQueryInterface());

  const routeOf = async id => (await models.Prescription.findByPk(id)).route;

  it("fills a null route in from the medication's configured route", async () => {
    const drug = await createDrug({ route: DRUG_ROUTES.topical });
    const prescription = await createPrescriptionWithoutRoute(drug.id);

    await runUp();

    expect(await routeOf(prescription.id)).toEqual(DRUG_ROUTES.topical);
  });

  it('reads a configured route whatever case it is stored in', async () => {
    const drug = await createDrug({ route: 'Topical' });
    const prescription = await createPrescriptionWithoutRoute(drug.id);

    await runUp();

    expect(await routeOf(prescription.id)).toEqual(DRUG_ROUTES.topical);
  });

  it('leaves a route the product does not recognise alone', async () => {
    const drug = await createDrug({ route: 'by mouth' });
    const prescription = await createPrescriptionWithoutRoute(drug.id);

    await runUp();

    expect(await routeOf(prescription.id)).toBeNull();
  });

  it('leaves a prescription whose medication has no configured route alone', async () => {
    const drug = await createDrug({ route: null });
    const prescription = await createPrescriptionWithoutRoute(drug.id);

    await runUp();

    expect(await routeOf(prescription.id)).toBeNull();
  });

  it('leaves a prescription whose medication configuration has been removed alone', async () => {
    const drug = await createDrug({ route: DRUG_ROUTES.topical, deletedAt: true });
    const prescription = await createPrescriptionWithoutRoute(drug.id);

    await runUp();

    expect(await routeOf(prescription.id)).toBeNull();
  });

  it('leaves a prescription that already has a route alone', async () => {
    const drug = await createDrug({ route: DRUG_ROUTES.topical });
    const prescription = await models.Prescription.create(
      fake(models.Prescription, { medicationId: drug.id, route: DRUG_ROUTES.oral }),
    );

    await runUp();

    expect(await routeOf(prescription.id)).toEqual(DRUG_ROUTES.oral);
  });

  it('fills in a soft-deleted prescription too, so no null route is left behind', async () => {
    const drug = await createDrug({ route: DRUG_ROUTES.topical });
    const prescription = await createPrescriptionWithoutRoute(drug.id);
    await prescription.destroy();

    await runUp();

    const updated = await models.Prescription.findByPk(prescription.id, { paranoid: false });
    expect(updated.deletedAt).not.toBeNull();
    expect(updated.route).toEqual(DRUG_ROUTES.topical);
  });
});
