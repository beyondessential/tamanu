/*
 * We use `hooks: false` in all transactions here to avoid triggering side effects that may violate
 * other records in the sync payload.
 *
 * Soft deletes and restores ride along on the record’s own INSERT/UPDATE, so `deleted_at` always
 * lands in the same statement as `updated_at_sync_tick`. Records pulled from central carry tick -1,
 * which the `set_updated_at_sync_tick` trigger stores as -999 so the facility never pushes them
 * them back. A separate paranoid `destroy()`/`restore()` would leave the tick out of its `SET`
 * clause; the trigger would then stamp the current tick and the facility would echo central’s own
 * delete straight back to it. On central, incoming records carry no tick, so the trigger stamps the
 * current one as usual.
 */

import { pick, uniqBy } from 'es-toolkit';
import type { Utils } from 'sequelize';
import asyncPool from 'tiny-async-pool';
import type { Model } from '../models/Model';
import { mergeRecord } from './mergeRecord';
import { getSyncTuning } from './syncTuning';

interface IncomingRecord {
  [attr: string]: any;
  /** Only present when {@link saveChangesForModel} attached a delete (`Fn`) or restore (`null`) */
  deletedAt?: Date | Utils.Fn | null;
}

export const saveCreates = async (model: typeof Model, records: IncomingRecord[]) => {
  // can end up with duplicate create records, e.g. if syncAllLabRequests is turned on, an
  // encounter may turn up twice, once because it is for a marked-for-sync patient, and once more
  // because it has a lab request attached
  const deduplicated = uniqBy(records, record => record.id);
  await model.bulkCreate(deduplicated, { hooks: false });
};

/**
 * Runs a record through the model's attribute setters, which is how a value reaches the column in
 * the form the column stores it — most of all the date and date-time setters, which normalise
 * whatever a client sends into the stored string form.
 *
 * {@link saveCreates} gets this for free: `bulkCreate` builds an instance per record. `Model.update`
 * works on raw values instead, and only picks the setters up as a side effect of validating, which
 * sync does not do (see {@link saveUpdates}). So the same build is done here, taking only the keys
 * the record itself carries so a model default can't be written over a column the payload leaves
 * alone.
 */
const applySetters = (model: typeof Model, values: IncomingRecord): IncomingRecord => {
  const built = model.build(values);
  const changed = built.changed();
  return changed ? { ...values, ...pick(built.get() as IncomingRecord, changed) } : values;
};

/**
 * Writes every existing record in the payload, including its `deletedAt` when the caller has
 * decided the record is being soft deleted (`Date`) or restored (`null`). A record without a
 * `deletedAt` key leaves that column alone.
 */
export const saveUpdates = async (
  model: typeof Model,
  incomingRecords: IncomingRecord[],
  idToExistingRecord: Record<string, IncomingRecord>,
  isCentralServer: boolean,
) => {
  const recordsToSave = isCentralServer
    ? // on the central server, merge the records coming in from different clients
      incomingRecords.map(incoming => {
        // deleted_at is not tracked in updated_at_by_field, so the field-wise merge can’t
        // arbitrate it: on a tick tie it would keep the existing value and drop the decision. Keep
        // the decision out of the merge and reapply it afterwards. A `deletedAt` key is only ever
        // present when saveChangesForModel attached a delete/restore decision — it strips any value
        // the client sent — so that decision is written as-is.
        const { deletedAt, ...incomingFields } = incoming;
        const merged = mergeRecord(idToExistingRecord[incoming.id]!, incomingFields);
        return 'deletedAt' in incoming ? { ...merged, deletedAt } : merged;
      })
    : // on the facility server, trust the resolved central server version
      incomingRecords;

  /**
   * Sequelize writes any key it doesn't recognise to the SET clause verbatim, after the mapped
   * attributes, so a raw column name in the payload (e.g. `deleted_at`) would silently override
   * the attribute it aliases (here, the `deletedAt` decision). Restrict the write to the model's
   * attributes so that can't happen.
   */
  const fields = Object.keys(model.getAttributes());
  await asyncPool(getSyncTuning().persistUpdateWorkerPoolSize, recordsToSave, async r => {
    // Strip `id` from the update payload — it's already in the WHERE clause and is
    // never supposed to change. Models with GENERATED ALWAYS `id` columns (e.g.
    // PatientOngoingPrescription, PatientFacility) rely on Sequelize re-picking values
    // from the validated instance's dataValues (where the column-level `set()` no-op
    // has already filtered `id` out). With `hooks: false`, `instance.validate()` no
    // longer returns the instance, so that re-pick is skipped and `id` slips through
    // into the SET clause — which Postgres rejects for GENERATED columns. Filtering
    // here keeps the write valid regardless of the hooks/validate behaviour.
    const { id, ...values } = r;
    /**
     * `validate: false` because a record is persisted as it stands, the same way whether or not
     * this server already holds it. `Model.update` validates by default where `bulkCreate` does
     * not, so without this a record central holds but the model rejects — a column the model marks
     * `allowNull: false` over a column the database leaves nullable, say — lands on a facility
     * silently the first time and throws on every pull after it. The facility cannot edit central's
     * copy, so that pull fails and retries until someone repairs the row by hand.
     */
    return model.update(applySetters(model, values), {
      where: { id },
      fields,
      paranoid: false,
      hooks: false,
      validate: false,
    });
  });
};
