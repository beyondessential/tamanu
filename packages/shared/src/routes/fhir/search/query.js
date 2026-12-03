import { last } from 'es-toolkit/compat';

import { pushToQuery } from './common';
import { generateWhereClause } from './where';
import { generateOrderClause } from './order';

/**
 * @param {*} query The request query Map (normalised)
 * @param {*} parameters The search parameters for the resource
 * @param {*} FhirResource The resource model
 * @param {{ ability }} options The client's ability, for the permission filters of chained resources
 */
export async function buildSearchQuery(query, parameters, FhirResource, { ability }) {
  const sql = {
    limit: parameters.get('_count').parameterSchema.getDefault(),
  };

  if (query.has('_sort')) {
    sql.order = generateOrderClause(query, parameters, FhirResource);
  }

  if (query.has('_count')) {
    const count = last(query.get('_count').flatMap(v => v.value));
    if (count === 0) {
      pushToQuery(query, '_summary', { value: ['count'] });
    } else {
      sql.limit = count;
    }
  }

  if (query.has('_page')) {
    const page = last(query.get('_page').flatMap(v => v.value));
    sql.offset = page * sql.limit;
  }

  // TODO: support _summary and _elements

  sql.where = await generateWhereClause(query, parameters, FhirResource, { ability });

  return sql;
}
