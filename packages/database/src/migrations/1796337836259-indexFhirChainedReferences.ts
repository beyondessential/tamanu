import { QueryInterface } from 'sequelize';

// Chained FHIR search matches a reference column against the references of the
// resources the rest of the chain finds, as `column ->> 'reference' IN (...)`.
// These serve the chain integrations use to find a facility's ServiceRequests,
// `encounter.service-provider.identifier=<facility code>`, so it can start from
// the facility's encounters rather than scanning every ServiceRequest. FHIR tables
// are not sync-tracked, so no sync_lookup rebuild is needed.
const INDEXES = [
  { table: 'service_requests', column: 'encounter' },
  { table: 'encounters', column: 'service_provider' },
];

const indexName = ({ table, column }: { table: string; column: string }) =>
  `${table}_${column}_reference`;

export async function up(query: QueryInterface): Promise<void> {
  for (const index of INDEXES) {
    await query.sequelize.query(
      `CREATE INDEX IF NOT EXISTS "${indexName(index)}" ON fhir."${index.table}" (("${index.column}" ->> 'reference'));`,
    );
  }
}

export async function down(query: QueryInterface): Promise<void> {
  for (const index of INDEXES) {
    await query.sequelize.query(`DROP INDEX IF EXISTS fhir."${indexName(index)}";`);
  }
}
