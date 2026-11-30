import { QueryInterface } from 'sequelize';

// Historical prescriptions imported straight into the database carry a NULL route, which the
// prescription form and the API both require. Fill each one in from the route configured against
// its medication in reference_drugs — the same value the form prefills when a drug is chosen — and
// leave the rest NULL for the clinical side to decide. The column stays nullable until they have.
//
// The route is read from reference_drugs rather than inferred from the medication's other
// prescriptions so that every server derives the same value: this migration runs on central and on
// each facility, reference_drugs is synced to all of them, but each facility holds only a subset of
// the prescriptions. Rows whose medication has no configured route, or a configured route that is
// not one the product recognises, are left alone.
//
// DML only (no DDL), so the ALTER-after-UPDATE pending-trigger-events problem does not apply.
//
// logs.changes: the UPDATE is a normal row change, so the changelog trigger records it.
//
// sync_lookup: the sync tick trigger is in its disabled mode during migrations, so the UPDATE does
// not bump updated_at_sync_tick and the incremental lookup build would not pick these rows up. Flag
// the model for a rebuild, which regenerates its sync_lookup rows from the corrected data at each
// row's existing tick — so facilities do not re-pull. They do not need to: the migration runs on
// each of them and heals the same rows from the same reference data. No-op on facilities, which
// have no sync_lookup.
//
// FHIR: prescriptions is an upstream of FhirMedicationRequest, so each updated row queues a
// materialisation job. The work is bounded by the rows that are actually wrong, and only those with
// a pharmacy order resolve to a resource, but on a deployment carrying thousands of them the queue
// has a burst to drain after the upgrade.
const UPDATE_SQL = `
  UPDATE prescriptions p
  SET route = lower(rd.route)
  FROM reference_drugs rd
  WHERE rd.reference_data_id = p.medication_id
    AND rd.deleted_at IS NULL
    AND p.route IS NULL
    AND lower(rd.route) IN (
      'dermal', 'ear', 'eye', 'intramuscular', 'intravenous', 'intraocular', 'intravitreal',
      'inhaled', 'nasal', 'oral', 'rectal', 'subcutaneous', 'sublingual', 'topical', 'vaginal'
    );

  SELECT flag_lookup_model_to_rebuild('prescriptions');
`;

export async function up(query: QueryInterface): Promise<void> {
  await query.sequelize.query(UPDATE_SQL);
}

export async function down(): Promise<void> {
  // DESTRUCTIVE: there is no record of which rows were backfilled, so the NULLs cannot be restored.
  // The backfilled rows hold their medication's configured route either way.
}
