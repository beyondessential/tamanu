import { describe, it, expect, vi } from 'vitest';

import { STEPS } from '../../src/steps/1796143865324-requeuePreAdmissionLocations.js';

const [step] = STEPS;

const makeArgs = ({ hasUnstamped = true, serverType = 'central' } = {}) => {
  const queries: string[] = [];
  return {
    args: {
      serverType,
      sequelize: {
        query: vi.fn(async (sql: string) => {
          queries.push(sql);
          if (sql.includes('SELECT EXISTS')) return [{ exists: hasUnstamped }];
          return [[], 0];
        }),
      },
      log: { info: vi.fn(), debug: vi.fn(), warn: vi.fn() },
    } as any,
    queries,
  };
};

describe('1796143865324-requeuePreAdmissionLocations', () => {
  it('runs after every migration, including on a deployment that had already run them', () => {
    expect(step.at).toBe(':end:');
    expect(step.after ?? []).toEqual([]);
  });

  it('claims a central server with placeholders never stamped for sync', async () => {
    const { args } = makeArgs();

    await expect(step.check!(args)).resolves.toBe(true);
  });

  it('stands down once the placeholders carry a tick', async () => {
    const { args } = makeArgs({ hasUnstamped: false });

    await expect(step.check!(args)).resolves.toBe(false);
  });

  it('leaves a facility server to receive them by sync', async () => {
    const { args, queries } = makeArgs({ serverType: 'facility' });

    await expect(step.check!(args)).resolves.toBe(false);
    expect(queries).toEqual([]);
  });

  it('re-marks only unstamped placeholders, for the trigger to stamp the current tick', async () => {
    const { args, queries } = makeArgs();

    await step.run(args);

    const [update] = queries;
    expect(update).toContain('UPDATE locations SET updated_at_sync_tick = 1');
    expect(update).toContain(`id LIKE 'location-preadmission-%'`);
    expect(update).toContain('updated_at_sync_tick = 0');
  });
});
