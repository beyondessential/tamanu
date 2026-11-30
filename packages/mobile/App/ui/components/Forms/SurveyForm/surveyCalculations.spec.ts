import { FieldTypes, getResultValue } from '~/ui/helpers/fields';
import { runCalculations } from '~/ui/helpers/calculations';
import { makeDummySurvey } from '/root/tests/helpers/mock';

describe('Survey calculations', () => {
  describe('CalculatedField', () => {
    it('should run a trivial calculation', () => {
      const survey = makeDummySurvey([
        { code: 'TEST', type: FieldTypes.CALCULATED, calculation: '1' },
      ]);
      const calculations = runCalculations(survey, {});
      expect(calculations.TEST).toEqual(1);
    });

    it('should run a simple calculation', () => {
      const survey = makeDummySurvey([
        { code: 'TEST', type: FieldTypes.CALCULATED, calculation: '1 + 1' },
      ]);
      const calculations = runCalculations(survey, {});
      expect(calculations.TEST).toEqual(2);
    });

    it('should run several calculations', () => {
      const survey = makeDummySurvey([
        { code: 'TEST', type: FieldTypes.CALCULATED, calculation: '3 * 5' },
        { code: 'TEST_2', type: FieldTypes.CALCULATED, calculation: '100 - 1' },
      ]);
      const calculations = runCalculations(survey, {});
      expect(calculations.TEST).toEqual(15);
      expect(calculations.TEST_2).toEqual(99);
    });

    it('should round the value to the configured number of decimal places', () => {
      const survey = makeDummySurvey([
        {
          code: 'TEST',
          type: 'CalculatedQuestion',
          calculation: '13 / 3',
          config: { rounding: 1 },
        },
      ]);
      const calculations = runCalculations(survey, {});
      expect(calculations.TEST).toEqual(4.3);
    });

    it('should round the value to a whole number if configured number of decimal places is 0', () => {
      const survey = makeDummySurvey([
        {
          code: 'TEST',
          type: 'CalculatedQuestion',
          calculation: '13 / 3',
          config: { rounding: 0 },
        },
      ]);
      const calculations = runCalculations(survey, {});
      expect(calculations.TEST).toEqual(4);
    });

    it('should use substitutions', () => {
      const survey = makeDummySurvey([
        { code: 'TEST', type: FieldTypes.CALCULATED, calculation: 'TEST_1 + TEST_2' },
      ]);
      const calculations = runCalculations(survey, {
        TEST_1: 24,
        TEST_2: 1000,
      });
      expect(calculations.TEST).toEqual(1024);
    });

    it('should use second-order substitutions', () => {
      const survey = makeDummySurvey([
        { code: 'TEST_BEFORE', type: FieldTypes.CALCULATED, calculation: 'TEST_1 + TEST_2' },
        { code: 'TEST_AFTER', type: FieldTypes.CALCULATED, calculation: 'TEST_BEFORE + 2000' },
      ]);
      const calculations = runCalculations(survey, {
        TEST_1: 24,
        TEST_2: 1000,
      });
      expect(calculations.TEST_AFTER).toEqual(3024);
    });

    it('should register errored calculations as undefined', () => {
      const survey = makeDummySurvey([
        { code: 'TEST_WORKS', type: FieldTypes.CALCULATED, calculation: 'TEST_1 * 3' },
        { code: 'TEST_BROKEN', type: FieldTypes.CALCULATED, calculation: 'TEST_NONEXISTENT' },
        { code: 'TEST_BROKEN_2', type: FieldTypes.CALCULATED, calculation: '1 + + / * 4' },
      ]);
      const calculations = runCalculations(survey, {
        TEST_1: 5,
      });
      expect(calculations.TEST_WORKS).toEqual(15);
      expect(calculations).toHaveProperty('TEST_BROKEN', null);
      expect(calculations).toHaveProperty('TEST_BROKEN_2', null);
    });

    it.each([
      ['round(INPUT * 2 / 3, 1)', 3.3],
      ['max(INPUT, 10) - min(INPUT, 10)', 5],
      ['INPUT >= 5 ? 1 : 0', 1],
      ['sum(INPUT, 1, 2) % 4', 0],
      ['abs(-INPUT) ^ 2', 25],
      ['pi * 0 + INPUT', 5],
      ['2 < INPUT <= 5 ? 1 : 0', 1],
      ['max([INPUT, 0])', 5],
    ])('should calculate %s', (calculation, expected) => {
      const survey = makeDummySurvey([{ code: 'TEST', type: FieldTypes.CALCULATED, calculation }]);
      const calculations = runCalculations(survey, { INPUT: 5 });
      expect(calculations.TEST).toEqual(expected);
    });

    it('should compare text answers with equalText', () => {
      const survey = makeDummySurvey([
        {
          code: 'TEST',
          type: FieldTypes.CALCULATED,
          calculation: 'equalText(SMOKER, "Yes") ? 1 : 0',
        },
      ]);
      expect(runCalculations(survey, { SMOKER: 'Yes' }).TEST).toEqual(1);
      expect(runCalculations(survey, { SMOKER: 'No' }).TEST).toEqual(0);
    });

    it.each([
      'x = 3',
      'f(x) = x; f(INPUT)',
      'INPUT; 1',
      'INPUT["constructor"]',
      '[INPUT, 1][1]',
      '[INPUT, 1]',
      'evaluate("1 + 1")',
      'createUnit("thing")',
      '5 cm',
      'INPUT cm to mm',
    ])('should give no value for %s', calculation => {
      const survey = makeDummySurvey([{ code: 'TEST', type: FieldTypes.CALCULATED, calculation }]);
      const calculations = runCalculations(survey, { INPUT: 5 });
      expect(calculations).toHaveProperty('TEST', null);
    });
  });

  describe('Results', () => {
    it('should return correct values for absent result field', () => {
      const survey = makeDummySurvey([{ code: 'TEST', type: 'Number' }]);
      const { result, resultText } = getResultValue(survey, { TEST: 123 });
      expect(result).toEqual(0);
      expect(resultText).toEqual('');
    });

    it('should use a result field', () => {
      const survey = makeDummySurvey([{ code: 'TEST', type: 'Result' }]);
      const { result, resultText } = getResultValue(survey, { TEST: 123 });
      expect(result).toEqual(123);
      expect(resultText).toEqual('123%');
    });

    it('should be OK with a result field that has no value', () => {
      const survey = makeDummySurvey([{ code: 'TEST', type: 'Result' }]);
      const { result, resultText } = getResultValue(survey, {});
      expect(result).toEqual(0);
      expect(resultText).toEqual('');
    });

    it('should use a calculated result field that has no value', () => {
      const survey = makeDummySurvey([
        { code: 'TEST', type: 'Number' },
        { code: 'RESULT', type: 'Result', calculation: 'TEST * 2' },
      ]);
      const values = runCalculations(survey, {
        TEST: 10,
      });
      const { result, resultText } = getResultValue(survey, values);
      expect(result).toEqual(20);
      expect(resultText).toEqual('20%');
    });

    describe('Visibility', () => {
      const visibilitySurvey = makeDummySurvey([
        { code: 'TEST_ALWAYS', type: 'Result' },
        { code: 'REF', type: 'Binary' },
        { code: 'TEST_CHECK', type: 'Result', visibilityCriteria: 'REF: Yes' },
        {
          code: 'TEST_CHECK_2',
          type: 'Result',
          visibilityCriteria: '{"encounterType": "admission"}',
        },
      ]);

      it('should use a visible result field', () => {
        const { result, resultText } = getResultValue(visibilitySurvey, {
          TEST_CHECK: 100,
          TEST_ALWAYS: 0,
          REF: true,
        });
        expect(result).toEqual(100);
        expect(resultText).toEqual('100%');
      });

      it('should ignore a non-visible result field', () => {
        const { result, resultText } = getResultValue(visibilitySurvey, {
          TEST_CHECK: 0,
          TEST_ALWAYS: 100,
          REF: false,
        });
        expect(result).toEqual(100);
        expect(resultText).toEqual('100%');
      });

      it('should check visibility with add on value', () => {
        const { result, resultText } = getResultValue(visibilitySurvey, {
          TEST_CHECK: 0,
          TEST_ALWAYS: 100,
          REF: false,
          TEST_CHECK_2: 200,
          encounterType: 'admission',
        });
        expect(result).toEqual(200);
        expect(resultText).toEqual('200%');
      });

      const multiVisibilitySurvey = makeDummySurvey([
        { code: 'TEST_A', type: 'Result', visibilityCriteria: 'REF: Yes' },
        { code: 'TEST_B', type: 'Result' },
        { code: 'REF', type: 'Binary' },
        { code: 'TEST_C', type: 'Result' },
      ]);

      it('should use the last result field if multiple are visible', () => {
        const { result, resultText } = getResultValue(multiVisibilitySurvey, {
          TEST_A: 0,
          TEST_B: 50,
          TEST_C: 100,
          REF: false,
        });
        expect(result).toEqual(100);
        expect(resultText).toEqual('100%');
      });
    });
  });
});
