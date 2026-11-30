import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiContext } from '@tamanu/ui-components';
import { TamanuApi } from '@api/TamanuApi';
import { usePortalSettingsQuery } from '@api/queries/usePortalSettingsQuery';
import {
  isPortalTelemetryEnabled,
  setPortalTelemetryEnabled,
  usePortalTelemetrySetting,
} from '../src/telemetry';
import { createFakeApi, fakePatient, renderPortal, stubTranslations } from './renderPortal';

const patient = { id: 'patient-1', email: 'patient@example.com', displayName: 'Pat' };

const signIn = async (api: TamanuApi, token: string) => {
  await api.setToken(token);
  api.setUser(patient);
};

describe('portal telemetry enablement across a session', () => {
  let api: TamanuApi;

  // Node's own localStorage shadows jsdom's and is undefined without a backing file. Tabs share
  // the saved session through it, so each test gets a fresh in-memory one.
  beforeEach(async () => {
    const items = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => items.set(key, String(value)),
      removeItem: (key: string) => items.delete(key),
    });
    api = new TamanuApi('0.0.0');
    await signIn(api, 'token-a');
  });

  afterEach(() => {
    setPortalTelemetryEnabled(api, false);
    vi.unstubAllGlobals();
  });

  it('is off before the setting is read', () => {
    expect(isPortalTelemetryEnabled(api)).toBe(false);
  });

  it('is on once the signed-in session reads the setting as on', () => {
    setPortalTelemetryEnabled(api, true);

    expect(isPortalTelemetryEnabled(api)).toBe(true);
  });

  it('is off once the signed-in session reads the setting as off', () => {
    setPortalTelemetryEnabled(api, true);
    setPortalTelemetryEnabled(api, false);

    expect(isPortalTelemetryEnabled(api)).toBe(false);
  });

  it('stays off when the setting is read with no patient signed in', async () => {
    await api.logout();
    setPortalTelemetryEnabled(api, true);

    expect(isPortalTelemetryEnabled(api)).toBe(false);
  });

  it('is off again after log out, and for the next sign-in until it reads the setting', async () => {
    setPortalTelemetryEnabled(api, true);

    await api.logout();
    expect(isPortalTelemetryEnabled(api)).toBe(false);

    await signIn(api, 'token-b');
    expect(isPortalTelemetryEnabled(api)).toBe(false);
  });

  it('is off again once the server turns the session away', async () => {
    setPortalTelemetryEnabled(api, true);

    await api.forgetRejectedSession();

    expect(isPortalTelemetryEnabled(api)).toBe(false);
  });

  it("is off again when another tab's session takes over", async () => {
    setPortalTelemetryEnabled(api, true);
    await new TamanuApi('0.0.0').setToken('token-b');

    await api.syncSession();

    expect(isPortalTelemetryEnabled(api)).toBe(false);
  });
});

describe('portal telemetry setting on a signed-in page', () => {
  const renderPage = (responses: Record<string, unknown>, page = <p>Signed-in page</p>) => {
    stubTranslations();
    const api = { ...createFakeApi(responses), signInId: 'sign-in-kamaka' };
    renderPortal({ page, path: '/details', api });
    return api;
  };

  const isEnabled = (api: ReturnType<typeof renderPage>) =>
    isPortalTelemetryEnabled(api as unknown as TamanuApi);

  const settingsLoadToSettle = async (api: ReturnType<typeof renderPage>) => {
    await screen.findByText('Signed-in page');
    await waitFor(() => expect(api.get).toHaveBeenCalledWith('settings'));
    await act(async () => {
      await new Promise(resolve => {
        setTimeout(resolve, 0);
      });
    });
  };

  afterEach(() => {
    setPortalTelemetryEnabled({ signInId: null } as TamanuApi, false);
    vi.unstubAllGlobals();
  });

  it('turns telemetry on when the settings say it is on', async () => {
    const api = renderPage({ me: fakePatient(), settings: { telemetry: { enabled: true } } });

    await waitFor(() => expect(isEnabled(api)).toBe(true));
  });

  it('leaves telemetry off when the settings say it is off', async () => {
    const api = renderPage({ me: fakePatient(), settings: { telemetry: { enabled: false } } });
    await settingsLoadToSettle(api);

    expect(isEnabled(api)).toBe(false);
  });

  it('leaves telemetry off when the settings do not carry the setting', async () => {
    const api = renderPage({ me: fakePatient(), settings: { features: {} } });
    await settingsLoadToSettle(api);

    expect(isEnabled(api)).toBe(false);
  });

  it('leaves telemetry off when the settings fail to load', async () => {
    const api = renderPage({ me: fakePatient() });
    await settingsLoadToSettle(api);

    expect(isEnabled(api)).toBe(false);
  });

  it('does not read the setting while no patient is signed in', async () => {
    const api = renderPage({ settings: { telemetry: { enabled: true } } });

    expect(await screen.findByText('Login')).toBeTruthy();
    expect(api.get).not.toHaveBeenCalledWith('settings');
    expect(isEnabled(api)).toBe(false);
  });

  it('shares one settings request with a page that reads the settings itself', async () => {
    const PageReadingSettings = () => {
      const { isSuccess } = usePortalSettingsQuery();
      return isSuccess ? <p>Settings read</p> : null;
    };
    const api = renderPage(
      { me: fakePatient(), settings: { telemetry: { enabled: true } } },
      <PageReadingSettings />,
    );

    await screen.findByText('Settings read');
    await waitFor(() => expect(isEnabled(api)).toBe(true));
    expect(api.get.mock.calls.filter(([endpoint]) => endpoint === 'settings')).toHaveLength(1);
  });
});

describe('portal telemetry setting across sign-ins in one tab', () => {
  afterEach(() => {
    setPortalTelemetryEnabled({ signInId: null } as TamanuApi, false);
  });

  it('starts off for a new sign-in until its own settings load returns, though the last had it on', async () => {
    const settingsOn = { telemetry: { enabled: true } };
    const settingsLoads: Array<(settings: unknown) => void> = [];
    const api = {
      signInId: 'sign-in-first',
      get: vi.fn(
        () =>
          new Promise(resolve => {
            settingsLoads.push(resolve);
          }),
      ),
    };
    const isEnabled = () => isPortalTelemetryEnabled(api as unknown as TamanuApi);
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { rerender } = renderHook(() => usePortalTelemetrySetting(true), {
      wrapper: ({ children }: { children: React.ReactNode }) => (
        <QueryClientProvider client={queryClient}>
          <ApiContext.Provider value={api}>{children}</ApiContext.Provider>
        </QueryClientProvider>
      ),
    });

    await waitFor(() => expect(settingsLoads).toHaveLength(1));
    settingsLoads[0](settingsOn);
    await waitFor(() => expect(isEnabled()).toBe(true));

    api.signInId = 'sign-in-second';
    rerender();
    expect(isEnabled()).toBe(false);

    await waitFor(() => expect(settingsLoads).toHaveLength(2));
    expect(isEnabled()).toBe(false);
    settingsLoads[1](settingsOn);
    await waitFor(() => expect(isEnabled()).toBe(true));
  });
});
