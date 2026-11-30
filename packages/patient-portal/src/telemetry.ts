import { useEffect } from 'react';
import { useLocation, matchPath } from 'react-router';
import { useQuery } from '@tanstack/react-query';

import { initBrowserTelemetry } from '@tamanu/ui-components';
import {
  type PortalSettings,
  portalSettingsQueryOptions,
} from '@api/queries/usePortalSettingsQuery';
import { useApi } from '@api/useApi';

// The portal's only id-bearing routes. Matched against the app's own route
// definitions so the pattern and its named params are explicit, never inferred.
const NAV_ROUTE_PATTERNS = ['/survey/:surveyId', '/register/:token'];

function resolveNavigationRoute(pathname: string): {
  route: string;
  pathParams: Record<string, string | undefined>;
} {
  for (const pattern of NAV_ROUTE_PATTERNS) {
    const match = matchPath({ path: pattern, end: false }, pathname);
    if (match) return { route: pattern, pathParams: match.params };
  }
  return { route: pathname, pathParams: {} };
}

import type { TamanuApi } from '@api/TamanuApi';

// spec: BTEL
// Browser performance telemetry for the patient portal. The portal talks to
// central (/api/portal), so its batches land on central's local raw store.

let telemetry: { startNavigation: Function; shutdown: Function } | null = null;

// The sign-in whose settings said telemetry is on. Off until a signed-in settings
// load says so, because the site may have turned telemetry off. Held against the
// sign-in rather than as a flag so that however the session ends (log out, a
// rejected token, another tab's session) the setting is forgotten with it.
let enabledSignInId: string | null = null;

export function setPortalTelemetryEnabled(api: TamanuApi, enabled: boolean) {
  enabledSignInId = enabled ? api.signInId : null;
}

export function isPortalTelemetryEnabled(api: TamanuApi) {
  return Boolean(enabledSignInId) && api.signInId === enabledSignInId;
}

/**
 * Reads the setting on every signed-in page and keeps the collector, which lives
 * outside React, in step with it. A load that fails leaves telemetry off.
 */
export const usePortalTelemetrySetting = (isSignedIn: boolean) => {
  const api = useApi() as TamanuApi;
  const { data: isSettingOn, isError } = useQuery({
    ...portalSettingsQueryOptions(api),
    enabled: isSignedIn,
    select: (settings: PortalSettings) => settings.telemetry?.enabled === true,
  });
  const isEnabled = isSignedIn && !isError && isSettingOn === true;
  const { signInId } = api;
  useEffect(() => {
    setPortalTelemetryEnabled(api, isEnabled);
  }, [api, isEnabled, signInId]);
};

export function initPortalTelemetry(api: TamanuApi) {
  telemetry = initBrowserTelemetry({
    api,
    isEnabled: () => isPortalTelemetryEnabled(api),
    // The interface is stamped by the ingest endpoint (the portal's own central
    // mount), so the client doesn't send it.
    getContextAttributes: () => ({
      deviceId: api.deviceId,
      appVersion: api.agentVersion,
      // The user and session are only known once signed in, and change with each sign-in.
      sessionId: api.signInId ? `portal-session-${api.signInId}` : null,
      userId: api.user?.id ?? null,
    }),
  });
  return telemetry;
}

export const PortalTelemetryRouteListener = () => {
  const location = useLocation();
  useEffect(() => {
    if (!telemetry) return;
    const { route, pathParams } = resolveNavigationRoute(location.pathname);
    const query = Object.fromEntries(new URLSearchParams(location.search));
    telemetry.startNavigation(route, pathParams, query);
  }, [location.pathname, location.search]);
  return null;
};
