import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';

import { route } from '@tamanu/api-client';

import { createQueryClient } from '../../helpers';
import { useProgramRegistryLinkedChartsQuery } from '../../../app/api/queries/useProgramRegistryLinkedChartsQuery';

const getMock = vi.fn();

vi.mock('../../../app/api/useApi', () => ({ useApi: () => ({ get: getMock }) }));

const renderQuery = (programRegistryId, patientId) => {
  const client = createQueryClient();
  return renderHook(
    ({ patientId }) => useProgramRegistryLinkedChartsQuery(programRegistryId, patientId),
    {
      initialProps: { patientId },
      wrapper: ({ children }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    },
  );
};

describe('useProgramRegistryLinkedChartsQuery', () => {
  beforeEach(() => {
    getMock.mockReset();
    getMock.mockResolvedValue({ data: [] });
  });

  it('waits for the patient before fetching', async () => {
    const { rerender } = renderQuery('registry-1', null);
    await new Promise(resolve => {
      setTimeout(resolve, 50);
    });
    expect(getMock).not.toHaveBeenCalled();

    rerender({ patientId: 'patient-1' });
    await waitFor(() => expect(getMock).toHaveBeenCalledTimes(1));
    expect(getMock).toHaveBeenCalledWith(
      route('programRegistry/:programRegistryId/linkedCharts', { programRegistryId: 'registry-1' }),
      { patientId: 'patient-1' },
    );
  });
});
