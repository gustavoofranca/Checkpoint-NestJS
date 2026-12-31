import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CatalogPage } from '../pages/CatalogPage';
import { fakeApi, json, problem } from '../test/fake-api';
import { ReviewForm } from './ReviewForm';
import { SearchField } from './SearchField';
import { TextField } from './TextField';

// WCAG 1.4.11: what shows where a form control is must reach 3:1 against what is around it. jsdom
// applies no CSS, so the colours are read from the theme and matched to the classes of each control.

// Read from disk: Vitest empties stylesheets that are imported.
const styles = readFileSync(join(import.meta.dirname, '../styles.css'), 'utf8');

// The value of --color-<name> in styles.css, if the theme has one.
function token(name: string): string | undefined {
  return new RegExp(`--color-${name}:\\s*(#[0-9a-f]{6});`).exec(styles)?.[1];
}

function luminance(hex: string): number {
  const [red = 0, green = 0, blue = 0] = [1, 3, 5].map((at) => {
    const channel = parseInt(hex.slice(at, at + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function ratio(one: string, other: string): number {
  const [light = 0, dark = 0] = [luminance(one), luminance(other)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

// The colour of a control's edge: its border or, with none, its fill. Variants such as
// hover:border-muted carry a colon and are not what it looks like at rest.
function edge(control: Element): string {
  for (const prefix of ['border-', 'bg-']) {
    for (const name of control.classList) {
      const colour = name.startsWith(prefix) ? token(name.slice(prefix.length)) : undefined;
      if (colour !== undefined) {
        return colour;
      }
    }
  }
  throw new Error(`no colour among "${control.className}"`);
}

// Each control's edge against the backgrounds it sits between.
function expectVisible(control: Element, ...around: string[]) {
  for (const name of around) {
    const behind = token(name);
    expect(behind).toBeDefined();
    expect(ratio(edge(control), behind ?? ''), `on ${name}`).toBeGreaterThanOrEqual(3);
  }
}

function withQueries(children: React.ReactNode) {
  const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={queries}>{children}</QueryClientProvider>;
}

describe('form control contrast', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows a text field on its card', () => {
    render(<TextField label="Email" />);

    expectVisible(screen.getByLabelText('Email'), 'surface', 'bg');
  });

  const renderReviewForm = () => {
    fakeApi({ 'GET /api/v1/games/hades/reviews/me': () => problem(404, 'No review yet.') });
    render(withQueries(<ReviewForm slug="hades" />));
    return screen.findByRole('textbox', { name: 'Review' });
  };

  it('shows the review text on its card', async () => {
    expectVisible(await renderReviewForm(), 'surface', 'bg');
  });

  it('shows the empty rating segments on their card', async () => {
    await renderReviewForm();

    const segments = screen.getAllByRole('radio').map((radio) => radio.nextElementSibling ?? radio);

    expect(segments).toHaveLength(5);
    for (const segment of segments) {
      expectVisible(segment, 'surface');
    }
  });

  it('shows the search field in the header', () => {
    const router = createMemoryRouter([{ path: '/', element: <SearchField /> }]);
    render(<RouterProvider router={router} />);

    expectVisible(screen.getByRole('searchbox'), 'bg', 'surface');
  });

  it('shows the sort box on the page', () => {
    fakeApi({
      'GET /api/v1/genres': () => json(200, { data: [] }),
      'GET /api/v1/games': () => json(200, { data: [], nextCursor: null }),
    });
    const router = createMemoryRouter([{ path: '/', element: <CatalogPage /> }]);
    render(withQueries(<RouterProvider router={router} />));

    expectVisible(screen.getByRole('combobox', { name: 'Sort by' }), 'bg', 'surface');
  });
});
