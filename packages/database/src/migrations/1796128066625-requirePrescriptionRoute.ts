import { QueryInterface } from 'sequelize';

// The product never saves a prescription without a route, but the column allowed it, so data
// written straight to the database could leave it empty and then break facility sync.

// BACKWARD INCOMPATIBLE: prescriptions.route is NOT NULL; an earlier release writing a null
// route will fail
export async function up(query: QueryInterface): Promise<void> {
  const [[{ count }]] = (await query.sequelize.query(
    'SELECT count(*)::int AS count FROM prescriptions WHERE route IS NULL',
  )) as [[{ count: number }], unknown];

  if (count > 0) {
    throw new Error(
      `Cannot make prescriptions.route required: ${count} prescription(s) have no route. ` +
        'Set a route on each of them before upgrading. Find them with: ' +
        'SELECT id, medication_id FROM prescriptions WHERE route IS NULL;',
    );
  }

  await query.sequelize.query('ALTER TABLE prescriptions ALTER COLUMN route SET NOT NULL');
}

export async function down(query: QueryInterface): Promise<void> {
  await query.sequelize.query('ALTER TABLE prescriptions ALTER COLUMN route DROP NOT NULL');
}
