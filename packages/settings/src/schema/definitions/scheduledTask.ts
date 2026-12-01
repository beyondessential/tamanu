import * as yup from 'yup';
import cronParser from 'cron-parser';
import { SETTING_EDITORS } from '@tamanu/constants';

import type { Setting, SettingsSchema } from '../../types';
import { msDurationSchema } from './msDuration';

// cron-parser alone accepts fewer than 5 fields, so the field count is checked here.
const CRON_PATTERN = /^([\dA-Za-z*,/?-]+\s+){4,5}[\dA-Za-z*,/?-]+$/;

// node-schedule parses with cron-parser and silently never runs a task whose
// expression it rejects, so refuse those before they are saved.
const isParseableCronExpression = (expression: string) => {
  try {
    cronParser.parseExpression(expression);
    return true;
  } catch {
    return false;
  }
};

export const cronExpressionSchema = yup
  .string()
  .matches(
    CRON_PATTERN,
    'must be a 5 or 6 field cron expression (a leading 6th field schedules seconds)',
  )
  .test(
    'parseable-cron-expression',
    'must be a valid cron expression, with every field in range (e.g. minutes 0-59, hours 0-23)',
    value => value == null || !CRON_PATTERN.test(value) || isParseableCronExpression(value),
  );

// Common shape for a scheduled background task: on/off switch, cron schedule, and an
// optional random start delay, plus any task-specific tuning knobs. Everything here is
// snapshot at server startup, so the whole schedules subtree is requiresRestart.
export const scheduledTaskSchema = (
  { schedule, enabled = true, jitterTime = null }: {
    schedule: string;
    enabled?: boolean;
    jitterTime?: string | null;
  },
  extraProperties: Record<string, Setting | SettingsSchema> = {},
): SettingsSchema => ({
  properties: {
    enabled: {
      name: 'Enabled',
      description: 'Whether this task runs at all',
      type: yup.boolean(),
      defaultValue: enabled,
    },
    schedule: {
      name: 'Schedule',
      description: 'Cron expression for when this task runs',
      type: cronExpressionSchema,
      defaultValue: schedule,
      editor: SETTING_EDITORS.CRON,
    },
    jitterTime: {
      name: 'Jitter',
      description:
        'Maximum random delay added to each run, e.g. ‘30s’, so tasks on many servers don’t all fire at once',
      type: msDurationSchema.nullable(),
      defaultValue: jitterTime,
    },
    ...extraProperties,
  },
});

// Shared tuning knobs used by several tasks.
export const batchingProperties = (
  batchSize: number,
  batchSleepAsyncDurationInMilliseconds: number,
): Record<string, Setting> => ({
  batchSize: {
    name: 'Batch size',
    description: 'Process all queued records in one run, in batches of this many',
    type: yup.number().integer().positive(),
    defaultValue: batchSize,
  },
  batchSleepAsyncDurationInMilliseconds: {
    name: 'Batch sleep',
    description: 'Pause between batches',
    type: yup.number().integer().positive(),
    defaultValue: batchSleepAsyncDurationInMilliseconds,
    unit: 'ms',
  },
});

export const limitProperty = (limit: number): Record<string, Setting> => ({
  limit: {
    name: 'Limit',
    description: 'Process at most this many records per task run',
    type: yup.number().integer().positive(),
    defaultValue: limit,
  },
});
