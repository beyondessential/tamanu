import { escapeRegExp } from 'es-toolkit/compat';
import { Op, Sequelize } from 'sequelize';
import * as yup from 'yup';

import {
  FHIR_DATETIME_PRECISION,
  FHIR_SEARCH_PARAMETERS,
  FHIR_SEARCH_PREFIXES,
  FHIR_SEARCH_TOKEN_TYPES,
} from '@tamanu/constants';
import { Invalid, getResultParameterNames, Unsupported } from '../../../utils/fhir';

import { FhirReference } from '../../../services/fhirTypes/reference';
import { prepareQuery } from '../../../tasks/fhir/prepareQuery';
import { findField } from './common';
import { getJsonbPath, getJsonbQueryFn } from './jsonb';

export async function generateWhereClause(query, parameters, FhirResource, { ability }) {
  const andWhere = [];
  const resultParamNames = getResultParameterNames();
  for (const [name, paramQueries] of query.entries()) {
    if (resultParamNames.includes(name)) continue;

    for (const paramQuery of paramQueries) {
      if (paramQuery.chain) {
        andWhere.push(await chainedMatch(paramQuery, ability));
        continue;
      }

      const def = parameters.get(name);
      if (def.path.length === 0) continue;

      andWhere.push(parameterMatch(def, paramQuery, FhirResource));
    }
  }

  // Filter to ensure all returned resources have been fully resolved
  return { resolved: true, [Op.and]: andWhere };
}

function parameterMatch(def, paramQuery, FhirResource) {
  const alternates = def.path.flatMap(([field, ...path]) => {
    const resolvedPath = [findField(FhirResource, field).field, ...path];
    return singleMatch(resolvedPath, paramQuery, def, FhirResource);
  });

  return { [Op.or]: alternates };
}

// spec: FSRCH#chained-search
// Built inside out: the last parameter's match on the last resource becomes a subquery
// of the references to it, which the link before matches against, and so on.
async function chainedMatch(paramQuery, ability) {
  const { links, def, Resource } = paramQuery.chain;

  let match = parameterMatch(def, paramQuery, Resource);
  for (const link of links.toReversed()) {
    const referencesSql = await referencesToMatchingResourcesSql(link.Target, match, ability);
    match = referenceInSubquery(link.def, link.Resource, referencesSql);
  }

  return match;
}

// spec: FSRCH#permissions-on-a-chain
async function referencesToMatchingResourcesSql(Target, match, ability) {
  const targetQuery = Target.applyPermissionsFilterToSearchQuery(
    { where: { resolved: true, [Op.and]: [match] } },
    ability,
  );
  const sql = await prepareQuery(Target, {
    ...targetQuery,
    attributes: [[Sequelize.literal(`'${Target.fhirName}/' || "id"`), 'reference']],
  });
  return sql.replace(/;\s*$/, '');
}

function referenceInSubquery(def, Resource, referencesSql) {
  const alternates = def.path.map(([field, ...path]) => {
    const column = findField(Resource, field).field;

    if (path.length === 0) {
      // the plain form lets an expression index on the column's reference serve it
      return Sequelize.literal(`"${column}" ->> 'reference' IN (${referencesSql})`);
    }

    if (!path.includes('[]')) {
      return Sequelize.literal(
        `"${column}" #>> '{${[...path, 'reference'].join(',')}}' IN (${referencesSql})`,
      );
    }

    const jsonbPath = getJsonbPath([column, ...path, 'reference']);
    return Sequelize.literal(
      `EXISTS (SELECT 1 FROM jsonb_path_query("${column}", '${jsonbPath}') AS chained_reference(value) WHERE chained_reference.value #>> '{}' IN (${referencesSql}))`,
    );
  });

  return { [Op.or]: alternates };
}

// The converse of each operator: the one that expresses the same predicate with
// its operands swapped (a > b is the same claim as b < a). This is not negation —
// the complement of `>` is `<=`, which would flip the boundary case and make `gt`
// behave as `ge`. The custom fhir.<~ family are converses of the regex operators
// in the same way: fhir.op_inverse_regex(regex, value) is defined as value ~ regex.
const CONVERSE_OPS = new Map([
  [Op.regexp, 'OPERATOR(fhir.<~)'],
  [Op.iRegexp, 'OPERATOR(fhir.<~*)'],
  [Op.notRegexp, 'OPERATOR(fhir.<!~)'],
  [Op.notIRegexp, 'OPERATOR(fhir.<!~*)'],
  ['OPERATOR(fhir.<~)', Op.regexp],
  ['OPERATOR(fhir.<~*)', Op.iRegexp],
  ['OPERATOR(fhir.<!~)', Op.notRegexp],
  ['OPERATOR(fhir.<!~*)', Op.notIRegexp],
  [Op.gt, Op.lt],
  [Op.gte, Op.lte],
  [Op.lt, Op.gt],
  [Op.lte, Op.gte],
]);
export function singleMatch(path, paramQuery, paramDef, Model) {
  return paramQuery.value.map(value => {
    const matches = typedMatch(value, paramQuery, paramDef).map(({ op, val, extraPath = [] }) => {
      const entirePath = [...path, ...extraPath];

      // optimisation in the simple case
      if (entirePath.length === 1) {
        return Sequelize.where(Sequelize.col(entirePath[0]), op, val);
      }

      const escaped =
        paramDef.type === FHIR_SEARCH_PARAMETERS.NUMBER
          ? val.toString()
          : Model.sequelize.escape(val);

      // the JSONB queries below are quite complex, and postgres' query planner
      // can't figure out how to optimise them. so we help it out by adding a
      // boolean condition that will let it use a GIN index as a pre-scan filter
      const optimisingCondition = `"${entirePath[0]}" @? '${getJsonbPath(entirePath)}'`;

      // need to take the converse of the op because we're writing the sql in the
      // opposite direction (match operator any(...)) instead of (value operator match)
      const converseOp = CONVERSE_OPS.get(op) ?? op;
      if (typeof converseOp === 'string') {
        // our custom inverse regex operators don't work with sequelize, so we
        // need to write literals for them. also see:
        // https://github.com/sequelize/sequelize/issues/13011
        // we're just writing the literal
        // instead of being able to use sequelize's utilities.
        // path: ['a', 'b', '[]', 'c', '[]', 'd']
        // sql: value operator ANY(SELECT jsonb_path_query(a, '$.b[*].c[*].d') #>> '{}');
        const selector = `ANY(SELECT jsonb_path_query(${entirePath[0]}, '${getJsonbPath(
          entirePath,
        )}') #>> '{}')`;

        return Sequelize.literal(`${escaped} ${converseOp} ${selector} AND ${optimisingCondition}`);
      }

      // while #>> works regardless of the jsonb path, using
      // explicit function names needs different treatment.
      const selector = Sequelize.fn('any', Sequelize.fn('select', getJsonbQueryFn(entirePath)));
      // Use a plain `{[Op.and]: [...]}` object rather than `Sequelize.and([...])` so the
      // resulting array is flat — `Sequelize.and(args)` rest-spreads into `{[Op.and]: [args]}`,
      // which forces sequelize to bottom out on a `[Where, Literal]` array that only passes its
      // canTreatArrayAsAnd check via `instanceof Where`. That fails when sequelize is loaded
      // twice (e.g. case-different paths in require.cache on Windows).
      return {
        [Op.and]: [
          // actual comparison
          Sequelize.where(Sequelize.literal(escaped), converseOp, selector),
          Sequelize.literal(optimisingCondition),
          ...(isExactStringMatch(paramDef, op, val)
            ? [Sequelize.literal(containmentCondition(entirePath, val, Model))]
            : []),
        ],
      };
    });

    return matches.length === 1 ? matches[0] : { [Op.and]: matches };
  });
}

// Token and reference values are JSON strings, so an exact match on one is the same as
// the column containing it. Unlike the comparison above, containment has a selectivity
// estimate, so the planner can tell one matching identifier from half the table. Without
// it, a chained search such as encounter.service-provider.identifier=<code> overestimates
// every level of the chain and scans each table in full rather than using its indexes.
function isExactStringMatch(paramDef, op, val) {
  return (
    [FHIR_SEARCH_PARAMETERS.TOKEN, FHIR_SEARCH_PARAMETERS.REFERENCE].includes(paramDef.type) &&
    op === Op.eq &&
    typeof val === 'string'
  );
}

// path: ['identifier', '[]', 'value'], val: 'A1'
// sql: "identifier" @> '[{"value":"A1"}]'::jsonb
function containmentCondition(entirePath, val, Model) {
  const [column, ...steps] = entirePath;
  const document = steps.reduceRight(
    (inner, step) => (step === '[]' ? [inner] : { [step]: inner }),
    val,
  );
  return `"${column}" @> ${Model.sequelize.escape(JSON.stringify(document))}::jsonb`;
}
function typedMatch(value, query, def) {
  switch (def.type) {
    case FHIR_SEARCH_PARAMETERS.NUMBER: {
      return [
        {
          op: prefixToOp(value.prefix),
          val: value.number,
        },
      ];
    }
    case FHIR_SEARCH_PARAMETERS.DATE: {
      switch (def.datePrecision) {
        case FHIR_DATETIME_PRECISION.DAYS:
          return [{ op: prefixToOp(value.prefix), val: value.date.sql.split(' ')[0] }];
        case FHIR_DATETIME_PRECISION.SECONDS:
          return [{ op: prefixToOp(value.prefix), val: value.date.sql }];
        default:
          throw new Unsupported(`unsupported date precision: ${def.datePrecision}`);
      }
    }
    case FHIR_SEARCH_PARAMETERS.STRING: {
      switch (query.modifier) {
        case undefined:
        case null:
        case 'starts-with':
          return [{ op: Op.iRegexp, val: `^${escapeRegExp(value)}.*` }];
        case 'ends-with':
          return [{ op: Op.iRegexp, val: `.*${escapeRegExp(value)}$` }];
        case 'contains':
          return [{ op: Op.iRegexp, val: `.*${escapeRegExp(value)}.*` }];
        case 'exact':
          return [{ op: Op.eq, val: value }];
        default:
          throw new Unsupported(`unsupported string modifier: ${query.modifier}`);
      }
    }
    case FHIR_SEARCH_PARAMETERS.TOKEN: {
      const { system, code } = value;
      switch (def.tokenType) {
        case FHIR_SEARCH_TOKEN_TYPES.CODING:
        case FHIR_SEARCH_TOKEN_TYPES.VALUE: {
          const valuePath = def.tokenType === FHIR_SEARCH_TOKEN_TYPES.VALUE ? 'value' : 'code';
          if (system && code) {
            return [
              {
                op: Op.eq,
                val: system,
                extraPath: ['system'],
              },
              {
                op: Op.eq,
                val: code,
                extraPath: [valuePath],
              },
            ];
          }

          if (system) {
            return [
              {
                op: Op.eq,
                val: system,
                extraPath: ['system'],
              },
            ];
          }

          if (code) {
            return [
              {
                op: Op.eq,
                val: code,
                extraPath: [valuePath],
              },
            ];
          }

          throw new Invalid('token searches require either or both of system|code');
        }
        case FHIR_SEARCH_TOKEN_TYPES.BOOLEAN: {
          return [
            {
              op: Op.eq,
              val: yup.boolean().validateSync(code), // just to cast it
            },
          ];
        }
        case FHIR_SEARCH_TOKEN_TYPES.PRESENCE: {
          const present = yup.boolean().validateSync(code);
          return [
            {
              op: present ? Op.not : Op.is,
              val: null,
            },
          ];
        }
        case FHIR_SEARCH_TOKEN_TYPES.STRING: {
          return [
            {
              op: Op.eq,
              val: code,
            },
          ];
        }
        default:
          throw new Unsupported(`unsupported search token type ${def.tokenType}`);
      }
    }
    case FHIR_SEARCH_PARAMETERS.REFERENCE: {
      const candidates = referenceCandidates(value, query.modifier, def);
      if (candidates.length === 1) {
        return [{ op: Op.eq, val: candidates[0], extraPath: ['reference'] }];
      }
      return [
        {
          op: Op.regexp,
          val: `^(${candidates.map(candidate => escapeRegExp(candidate)).join('|')})$`,
          extraPath: ['reference'],
        },
      ];
    }
    default:
      throw new Unsupported(`unsupported search type ${def.type}`);
  }
}

// spec: FSRCH#reference-parameters
// The `Type/id` strings a reference search value can match, which is how resolved
// references are stored. Unresolved references are stored otherwise, so never match.
function referenceCandidates(value, modifier, def) {
  const referenceTypes = def.referenceTypes ?? [];
  if (modifier && !referenceTypes.includes(modifier)) {
    throw new Unsupported(`unsupported reference modifier: ${modifier}`);
  }

  const { type, id } = value.url ? referenceFromUrl(value.url) : value;
  if (!id) {
    throw new Invalid('reference searches require an id');
  }
  if (type && modifier && type !== modifier) {
    throw new Invalid(`reference type ${type} does not match the :${modifier} modifier`);
  }

  const types = type ? [type] : modifier ? [modifier] : referenceTypes;
  for (const candidateType of types) {
    if (!referenceTypes.includes(candidateType)) {
      throw new Unsupported(`reference cannot point at ${candidateType}`);
    }
  }

  return types.map(candidateType => `${candidateType}/${id}`);
}

function referenceFromUrl(url) {
  try {
    const { resourceType, id } = FhirReference.parse(new URL(String(url)).pathname);
    if (!resourceType) {
      throw new Error('no resource type');
    }
    return { type: resourceType, id };
  } catch (err) {
    throw new Invalid(`reference URL must end in a resource type and id: ${url}`);
  }
}
function prefixToOp(prefix) {
  switch (prefix) {
    case null:
    case FHIR_SEARCH_PREFIXES.EQ:
      return Op.eq;
    case FHIR_SEARCH_PREFIXES.NE:
      return Op.ne;
    case FHIR_SEARCH_PREFIXES.LT:
      return Op.lt;
    case FHIR_SEARCH_PREFIXES.GT:
      return Op.gt;
    case FHIR_SEARCH_PREFIXES.LE:
      return Op.lte;
    case FHIR_SEARCH_PREFIXES.GE:
      return Op.gte;
    default:
      throw new Unsupported(`unsupported search prefix: ${prefix}`);
  }
}
