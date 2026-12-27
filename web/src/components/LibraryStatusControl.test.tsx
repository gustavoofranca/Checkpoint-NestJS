import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GameDetail, LibraryEntry, LibraryStatus } from '../api/types';
import { fakeApi, json, problem } from '../test/fake-api';
import { LibraryStatusControl } from './LibraryStatusControl';

const HADES: GameDetail = {
  id: '00000000-0000-4000-8000-000000000001',
  slug: 'hades',
  title: 'Hades',
  headerImageUrl: 'https://images.checkpoint.test/hades.jpg',
  releaseDate: '2020-09-17',
  genres: [],
  rating: { average: 0, count: 0 },
  isFree: true,
  price: null,
  shortDescription: 'Escape the underworld.',
  developers: [],
  publishers: [],
};

const ENTRY = `/api/v1/me/library/${HADES.id}`;

const later = () => new Promise((resolve) => setTimeout(resolve, 10));

// A library that keeps what it is told, with every write held until the test answers it. When
// `down`, the entry cannot be read either.
async function libraryControl() {
  let saved: LibraryEntry | null = null;
  const writes: ((accepted: boolean) => void)[] = [];
  const api = { down: false, writes };
  fakeApi({
    [`DELETE ${ENTRY}`]: () => {
      saved = null;
      return new Response(null, { status: 204 });
    },
    [`GET ${ENTRY}`]: () => {
      if (api.down) {
        return problem(503, 'Down.');
      }
      return saved === null ? problem(404, 'Not in the library.') : json(200, saved);
    },
    [`PUT ${ENTRY}`]: async (request) => {
      const { status } = (await request.json()) as { status: LibraryStatus };
      return new Promise<Response>((resolve) => {
        writes.push((accepted) => {
          if (accepted) {
            saved = { game: HADES, status, updatedAt: '2026-10-02T00:00:00.000Z' };
            resolve(json(200, saved));
          } else {
            resolve(problem(503, 'Not now.'));
          }
        });
      });
    },
  });
  const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queries}>
      <LibraryStatusControl game={HADES} />
    </QueryClientProvider>,
  );
  await vi.waitFor(() => {
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Playing' }).disabled).toBe(false);
  });
  return api;
}

// Choosing Playing and then, before the API has answered, Completed.
async function chooseTwice(api: Awaited<ReturnType<typeof libraryControl>>) {
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Playing' }));
  await user.click(screen.getByRole('button', { name: 'Completed' }));
  await vi.waitFor(() => {
    expect(api.writes).toHaveLength(2);
  });
}

async function answer(api: Awaited<ReturnType<typeof libraryControl>>, ...accepted: boolean[]) {
  for (const [index, ok] of accepted.entries()) {
    await act(async () => {
      api.writes[index]?.(ok);
      await later();
    });
  }
}

const shownAsChosen = () =>
  screen.queryAllByRole('button', { pressed: true }).map((button) => button.textContent);

describe('LibraryStatusControl', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows a choice at once, before the API answers', async () => {
    const api = await libraryControl();

    await chooseTwice(api);

    expect(shownAsChosen()).toEqual(['Completed']);
  });

  it('shows no status after two quick changes that both fail', async () => {
    const api = await libraryControl();
    await chooseTwice(api);

    await answer(api, false, false);

    expect(shownAsChosen()).toEqual([]);
    expect(screen.getByRole('alert').textContent).toContain('previous status was kept');
  });

  it('shows no unsaved status when the API cannot be read either', async () => {
    const api = await libraryControl();
    await chooseTwice(api);

    api.down = true;
    await answer(api, false, false);

    expect(screen.queryByRole('button', { name: 'Playing' })).not.toBeNull();
    expect(shownAsChosen()).toEqual([]);
  });

  it('shows the second change when only the first one fails', async () => {
    const api = await libraryControl();
    await chooseTwice(api);

    await answer(api, false, true);

    expect(shownAsChosen()).toEqual(['Completed']);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows the first change when only the second one fails, even if it cannot be read', async () => {
    const api = await libraryControl();
    await chooseTwice(api);

    api.down = true;
    await answer(api, true, false);

    expect(shownAsChosen()).toEqual(['Playing']);
  });

  it('keeps the keyboard on the heading when "Remove" takes itself away', async () => {
    const api = await libraryControl();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Playing' }));
    await vi.waitFor(() => {
      expect(api.writes).toHaveLength(1);
    });
    await answer(api, true);
    screen.getByRole('button', { name: 'Remove' }).focus();

    await user.keyboard('{Enter}');

    await vi.waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull();
    });
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'In your library' }));
  });
});
