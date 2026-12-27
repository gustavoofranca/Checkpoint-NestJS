import { act } from '@testing-library/react';
import type { QueryClient, QueryKey } from '@tanstack/react-query';
import { expect } from 'vitest';

// Makes a cached answer go stale and waits for the failed refetch to reach the screen: the query
// client reports on a later task, so asserting right after the fetch would see the old page.
export async function failedRefetch(queries: QueryClient, queryKey: QueryKey): Promise<void> {
  await act(async () => {
    await queries.invalidateQueries({ queryKey, exact: true });
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
  expect(queries.getQueryState(queryKey)?.status).toBe('error');
}
