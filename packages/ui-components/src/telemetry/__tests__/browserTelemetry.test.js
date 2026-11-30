import { describe, expect, it, vi } from 'vitest';

import { initBrowserTelemetry, TELEMETRY_ENDPOINT } from '../browserTelemetry';

// Times one request through the client's telemetry sink, then flushes what was collected.
const collectOneRequest = async options => {
  const api = { setTelemetrySink: vi.fn(), post: vi.fn(async () => {}) };
  const telemetry = initBrowserTelemetry({
    api,
    getContextAttributes: () => ({ deviceId: 'web-test', appVersion: '0.0.0' }),
    ...options,
  });
  const [[sink]] = api.setTelemetrySink.mock.calls;
  sink({ phase: 'start', id: 1, endpoint: 'patient', method: 'GET' });
  sink({ phase: 'settle', id: 1, status: 200 });
  await telemetry.shutdown();
  return api;
};

describe('initBrowserTelemetry', () => {
  it('sends what it collects while telemetry is on', async () => {
    const api = await collectOneRequest({ isEnabled: () => true });

    expect(api.post).toHaveBeenCalledTimes(1);
    const [endpoint, { spans }] = api.post.mock.calls[0];
    expect(endpoint).toBe(TELEMETRY_ENDPOINT);
    expect(spans).toHaveLength(1);
  });

  it('collects and sends nothing while telemetry is off', async () => {
    const api = await collectOneRequest({ isEnabled: () => false });

    expect(api.post).not.toHaveBeenCalled();
  });

  it('collects and sends nothing for a client that does not say whether telemetry is on', async () => {
    const api = await collectOneRequest();

    expect(api.post).not.toHaveBeenCalled();
  });
});
