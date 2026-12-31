import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Review } from '../api/types';
import { fakeApi, json, problem } from '../test/fake-api';
import { ReviewForm } from './ReviewForm';

const OWN = '/api/v1/games/hades/reviews/me';

const REVIEW: Review = {
  id: 'review-1',
  rating: 3,
  body: 'A long enough review.',
  createdAt: '2026-10-01T00:00:00.000Z',
  updatedAt: '2026-10-01T00:00:00.000Z',
  author: { username: 'demo_ana' },
};

function renderForm(existing: Review | null, routes: Parameters<typeof fakeApi>[0] = {}) {
  const calls = fakeApi({
    [`GET ${OWN}`]: () =>
      existing === null ? problem(404, 'No review yet.') : json(200, existing),
    [`PUT ${OWN}`]: () => json(200, REVIEW),
    [`DELETE ${OWN}`]: () => new Response(null, { status: 204 }),
    ...routes,
  });
  const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queries}>
      <ReviewForm slug="hades" />
    </QueryClientProvider>,
  );
  return calls;
}

// Fills the empty form and leaves the keyboard on its button.
async function writeReview() {
  const user = userEvent.setup();
  await user.click(await screen.findByRole('radio', { name: '3 out of 5' }));
  await user.type(screen.getByRole('textbox', { name: 'Review' }), REVIEW.body);
  screen.getByRole('button', { name: 'Publish review' }).focus();
  return user;
}

const heading = (name: string) => screen.getByRole('heading', { name });

describe('ReviewForm keyboard focus', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is on the form heading after a review is published', async () => {
    renderForm(null);
    const user = await writeReview();

    await user.keyboard('{Enter}');
    await screen.findByRole('button', { name: 'Save changes' });

    expect(document.activeElement).toBe(heading('Your review'));
  });

  it('is on the form heading after a review is deleted', async () => {
    renderForm(REVIEW);
    const user = userEvent.setup();
    (await screen.findByRole('button', { name: 'Delete review' })).focus();

    await user.keyboard('{Enter}');
    await screen.findByRole('button', { name: 'Publish review' });

    expect(document.activeElement).toBe(heading('Write a review'));
  });

  // The button is disabled while the request runs, which in a browser drops its focus.
  it('leaves the disabled button before a save that fails', async () => {
    renderForm(null, { [`PUT ${OWN}`]: () => problem(503, 'Not now.') });
    const user = await writeReview();

    await user.keyboard('{Enter}');
    await screen.findByRole('alert');

    expect(document.activeElement).toBe(heading('Write a review'));
  });
});

describe('ReviewForm submitted incomplete', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('focuses the rating when none is chosen', async () => {
    renderForm(null);
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Publish review' }));

    expect(document.activeElement).toBe(screen.getByRole('radio', { name: '1 out of 5' }));
  });

  it('focuses the text when only that is missing', async () => {
    renderForm(null);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('radio', { name: '4 out of 5' }));

    await user.click(screen.getByRole('button', { name: 'Publish review' }));

    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Review' }));
  });
});
