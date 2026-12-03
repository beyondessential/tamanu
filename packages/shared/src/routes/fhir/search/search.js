import asyncHandler from 'express-async-handler';
import { ValidationError } from 'yup';
import {
  Invalid,
  normaliseParameters,
  OperationOutcome,
  Unsupported,
} from '../../../utils/fhir';

import { SearchBundleResponse } from './SearchBundleResponse';
import { isChainedParameterName, resolveChain } from './chain';
import { pushToQuery } from './common';
import { resolveIncludes, retrieveIncludes } from './include';
import { buildSearchQuery } from './query';
import { resolveSettings } from '../utils';

export function searchHandler(FhirResource) {
  return asyncHandler(async (req, res) => {
    const settings = resolveSettings(req);
    const parameters = await normaliseParameters(FhirResource, settings);
    const query = await parseRequest(req, parameters, {
      FhirResource,
      models: req.store.models,
      ability: req.ability,
      settings,
    });

    let includes = null;
    if (query.has('_include')) {
      includes = resolveIncludes(req.store.models, query, parameters, FhirResource);
    }

    let sqlQuery = await buildSearchQuery(query, parameters, FhirResource, { ability: req.ability });
    sqlQuery = FhirResource.applyPermissionsFilterToSearchQuery(sqlQuery, req.ability);

    const total = await FhirResource.count(sqlQuery);
    const records = await FhirResource.findAll(sqlQuery);
    const { included, errors } = await retrieveIncludes(
      req.store.models,
      records,
      includes,
      FhirResource,
    );

    const bundle = new SearchBundleResponse(records, {
      total,
    });

    bundle.addSelfUrl(req);
    bundle.addIncluded(included);
    bundle.addIssues(errors);

    res.send(bundle.asFhir());
  });
}

async function parseRequest(req, parameters, chainContext) {
  const pairs = Object.entries(req.query).flatMap(([name, values]) =>
    Array.isArray(values) ? values.map(v => [name, v]) : [[name, values]],
  );

  const errors = [];
  const query = new Map();
  for (const [name, value] of pairs) {
    let parsedName;
    try {
      parsedName = await parseParameterName(name, parameters, chainContext);
    } catch (err) {
      if (!(err instanceof Unsupported)) throw err;
      // TODO: support Prefer: handling=lenient
      errors.push(err);
      continue;
    }
    const { param, def, modifier, chain } = parsedName;

    const values = [];
    for (const part of value.split(',')) {
      try {
        values.push(await def.parameterSchema.validate(part));
      } catch (err) {
        if (err instanceof ValidationError) {
          errors.push(OperationOutcome.fromYupError(err, param));
        } else {
          errors.push(
            new Invalid(err.message, {
              expression: param,
            }),
          );
        }
      }
    }

    pushToQuery(query, param, {
      modifier,
      value: values,
      chain,
    });
  }

  if (errors.length > 0) {
    throw new OperationOutcome(errors);
  }

  return query;
}

/**
 * A chained name is kept whole as the query key, with its resolved chain on each entry,
 * so the where clause can be built from the chain rather than this resource's parameters.
 */
async function parseParameterName(name, parameters, chainContext) {
  if (isChainedParameterName(name)) {
    const chain = await resolveChain(name, { ...chainContext, parameters });
    return { param: name, def: chain.def, modifier: chain.modifier, chain };
  }

  const [param, modifier] = name.split(':', 2);
  if (!parameters.has(param)) {
    throw new Unsupported(`parameter is not supported: ${param}`);
  }
  return { param, def: parameters.get(param), modifier, chain: null };
}
