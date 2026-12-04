import { describe, expect, it } from 'vitest';
import { DataTypes, Sequelize } from 'sequelize';

import {
  FHIR_DATETIME_PRECISION,
  FHIR_SEARCH_PARAMETERS,
  FHIR_SEARCH_PREFIXES,
  FHIR_SEARCH_TOKEN_TYPES,
} from '@tamanu/constants';

import { singleMatch } from '../../../../src/routes/fhir/search/where';

// A JSONB path is rendered as `value <op> ANY(SELECT jsonb_path_query(...))`, which
// swaps the operands relative to the search's own `resource <op> value` reading. The
// operator therefore has to be flipped to its converse, and getting that wrong (taking
// the complement instead) moves the boundary case from one prefix to its twin. These
// tests read the operator straight out of the emitted SQL, because an end-to-end search
// cannot currently tell the two mappings apart — see the D2 card.

// No connection is opened: selectQuery is a pure string builder.
const sequelize = new Sequelize({ dialect: 'postgres' });
const FhirEncounter = sequelize.define(
  'FhirEncounter',
  { actualPeriod: DataTypes.JSONB, status: DataTypes.TEXT },
  { tableName: 'encounters', timestamps: false },
);

function renderWhere(where) {
  return sequelize.dialect.queryGenerator.selectQuery(
    'encounters',
    { where, model: FhirEncounter },
    FhirEncounter,
  );
}

function renderSingleMatch(path, paramQuery, paramDef) {
  const [match] = singleMatch(path, paramQuery, paramDef, FhirEncounter);
  return renderWhere(match);
}

function dateQuery(prefix, sql) {
  return { value: [{ prefix, date: { sql } }] };
}

const DATE_PARAM = {
  type: FHIR_SEARCH_PARAMETERS.DATE,
  datePrecision: FHIR_DATETIME_PRECISION.SECONDS,
};

describe('singleMatch', () => {
  describe('ordering comparisons on a JSONB path', () => {
    // Each prefix must land on its converse, not its complement. The complement of
    // `>` is `<=`, which would make a `gt` search match a resource value equal to the
    // search value — that is `ge` behaviour, and the FHIR search spec is explicit that
    // only `ge`/`le` admit the boundary case.
    const CONVERSES = [
      [FHIR_SEARCH_PREFIXES.GT, '<'],
      [FHIR_SEARCH_PREFIXES.GE, '<='],
      [FHIR_SEARCH_PREFIXES.LT, '>'],
      [FHIR_SEARCH_PREFIXES.LE, '>='],
    ];

    it.each(CONVERSES)('flips %s to its converse %s', (prefix, expectedOperator) => {
      const sql = renderSingleMatch(
        ['actualPeriod', 'start'],
        dateQuery(prefix, '2024-01-01 05:00:00'),
        DATE_PARAM,
      );

      expect(sql).toContain(`'2024-01-01 05:00:00' ${expectedOperator} any(select(`);
    });

    it('does not flip a symmetric comparison', () => {
      const sql = renderSingleMatch(
        ['actualPeriod', 'start'],
        dateQuery(FHIR_SEARCH_PREFIXES.EQ, '2024-01-01 05:00:00'),
        DATE_PARAM,
      );

      expect(sql).toContain(`'2024-01-01 05:00:00' = any(select(`);
    });

    it('keeps the GIN pre-scan condition alongside the comparison', () => {
      const sql = renderSingleMatch(
        ['actualPeriod', 'start'],
        dateQuery(FHIR_SEARCH_PREFIXES.GT, '2024-01-01 05:00:00'),
        DATE_PARAM,
      );

      expect(sql).toContain(`"actualPeriod" @? '$.start'`);
    });
  });

  describe('a single-column path', () => {
    it('uses the operator directly, with no flip', () => {
      const sql = renderSingleMatch(
        ['status'],
        dateQuery(FHIR_SEARCH_PREFIXES.GT, '2024-01-01 05:00:00'),
        DATE_PARAM,
      );

      expect(sql).toContain(`"status" > '2024-01-01 05:00:00'`);
    });
  });

  describe('string matching on a JSONB path', () => {
    // fhir.<~* is the converse of ~*: op_inverse_regexi(regex, value) is defined in the
    // baseline migration as `value ~* regex`, so the same predicate with swapped operands.
    it('flips a case-insensitive regex to the custom converse operator', () => {
      const sql = renderSingleMatch(['name', '[]', 'family'], { value: ['Smith'] }, {
        type: FHIR_SEARCH_PARAMETERS.STRING,
      });

      expect(sql).toContain(`'^Smith.*' OPERATOR(fhir.<~*) ANY(SELECT jsonb_path_query(`);
    });

    it('does not flip an exact match', () => {
      const sql = renderSingleMatch(
        ['name', '[]', 'family'],
        { value: ['Smith'], modifier: 'exact' },
        { type: FHIR_SEARCH_PARAMETERS.STRING },
      );

      expect(sql).toContain(`'Smith' = any(select(`);
    });
  });

  // spec: FSRCH#reference-parameters
  describe('reference matching on a JSONB path', () => {
    // No materialised resource has a reference parameter that can point at more than one
    // type yet, so a bare id's matching across types is only reachable here.
    const MULTI_TYPE_PARAM = {
      type: FHIR_SEARCH_PARAMETERS.REFERENCE,
      referenceTypes: ['Patient', 'Group'],
    };

    it('matches a bare id against every type the parameter can point at', () => {
      const sql = renderSingleMatch(['subject'], { value: [{ id: 'abc123' }] }, MULTI_TYPE_PARAM);

      expect(sql).toContain(
        `'^(Patient/abc123|Group/abc123)$' OPERATOR(fhir.<~) ANY(SELECT jsonb_path_query(`,
      );
    });

    it('narrows a bare id to the type modifier', () => {
      const sql = renderSingleMatch(
        ['subject'],
        { value: [{ id: 'abc123' }], modifier: 'Group' },
        MULTI_TYPE_PARAM,
      );

      expect(sql).toContain(`'Group/abc123' = any(select(`);
    });

    it('matches a Type/id value against that type alone', () => {
      const sql = renderSingleMatch(
        ['subject'],
        { value: [{ type: 'Patient', id: 'abc123' }] },
        MULTI_TYPE_PARAM,
      );

      expect(sql).toContain(`'Patient/abc123' = any(select(`);
    });

    it('refuses a type the parameter cannot point at', () => {
      expect(() =>
        renderSingleMatch(
          ['subject'],
          { value: [{ type: 'Practitioner', id: 'abc123' }] },
          MULTI_TYPE_PARAM,
        ),
      ).toThrow('reference cannot point at Practitioner');
    });
  });

  describe('containment alongside exact token and reference matches', () => {
    it('adds the containment a token value match implies', () => {
      const sql = renderSingleMatch(['identifier', '[]'], { value: [{ code: 'A1' }] }, {
        type: FHIR_SEARCH_PARAMETERS.TOKEN,
        tokenType: FHIR_SEARCH_TOKEN_TYPES.VALUE,
      });

      expect(sql).toContain(`"identifier" @> '[{"value":"A1"}]'::jsonb`);
    });

    it('adds the containment a reference match implies', () => {
      const sql = renderSingleMatch(['encounter'], { value: [{ type: 'Encounter', id: 'abc123' }] }, {
        type: FHIR_SEARCH_PARAMETERS.REFERENCE,
        referenceTypes: ['Encounter'],
      });

      expect(sql).toContain(`"encounter" @> '{"reference":"Encounter/abc123"}'::jsonb`);
    });

    it('leaves string and date matches alone', () => {
      const stringSql = renderSingleMatch(
        ['name', '[]', 'family'],
        { value: ['Smith'], modifier: 'exact' },
        { type: FHIR_SEARCH_PARAMETERS.STRING },
      );
      const dateSql = renderSingleMatch(
        ['actualPeriod', 'start'],
        dateQuery(FHIR_SEARCH_PREFIXES.EQ, '2024-01-01 05:00:00'),
        DATE_PARAM,
      );

      expect(stringSql).not.toContain('@>');
      expect(dateSql).not.toContain('@>');
    });
  });
});
