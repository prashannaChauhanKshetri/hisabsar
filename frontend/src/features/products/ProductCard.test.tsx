import { render, screen } from '@testing-library/react';
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';

import type { Option, Product, Variant } from '@/api/model';
import '@/app/i18n';
import { Providers } from '@/app/providers';

import { ProductCard } from './ProductCard';

// Swatch colours are the shop's own data from the API, not app styling.
/* eslint-disable hisabsar/no-raw-style-values */
const options: Option[] = [
  { id: '1', kind: 'size', value: 'S', sortOrder: 0 },
  { id: '2', kind: 'size', value: 'M', sortOrder: 1 },
  { id: '3', kind: 'colour', value: 'Black', hex: '#1F1F1F', sortOrder: 0 },
  { id: '4', kind: 'colour', value: 'Maroon', hex: '#7A1F2B', sortOrder: 1 },
];
/* eslint-enable hisabsar/no-raw-style-values */

function variant(size: string, colour: string, priceNpr: number, onHand: number): Variant {
  return {
    id: `${size}-${colour}`,
    size,
    colour,
    barcode: '20000001',
    priceNpr,
    lowStockLevel: 0,
    isActive: true,
    onHand,
  };
}

const product: Product = {
  id: 'p1',
  code: 'A-12',
  name: 'Cotton kurta',
  nameNe: '',
  categoryId: null,
  fabric: '',
  description: '',
  isActive: true,
  showOnline: false,
  tiktokUrl: '',
  photos: [],
  // Made in an order that is not the shop's: M before S, Maroon before Black.
  variants: [variant('M', 'Maroon', 1800, 2), variant('S', 'Black', 1500, 1)],
};

/** The card links to the product, so it needs a router around it. */
async function renderCard(shown: Product = product) {
  const rootRoute = createRootRoute({
    component: () => (
      <ul>
        <ProductCard product={shown} categoryName="Kurta" options={options} />
      </ul>
    ),
  });
  const router = createRouter({
    routeTree: rootRoute,
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  render(
    <Providers env="test">
      <RouterProvider router={router} />
    </Providers>,
  );
  await screen.findByRole('link', { name: 'Cotton kurta' });
}

/** The small line above the name: the design code, then the fabric. */
const codeLine = () => screen.getByText('A-12', { selector: 'span' }).parentElement;

describe('ProductCard', () => {
  it('lists sizes and colours in the shop order, whatever order the variants were made in', async () => {
    await renderCard();
    expect(screen.getByText('S · M')).toBeInTheDocument();
    const swatches = screen.getAllByRole('img').map((el) => el.getAttribute('aria-label'));
    expect(swatches).toEqual(['Black', 'Maroon']);
  });

  it('shows the fabric next to the design code', async () => {
    await renderCard({ ...product, fabric: 'Rayon' });
    expect(codeLine()).toHaveTextContent(/^A-12 · Rayon$/);
  });

  it('shows only the design code when the fabric is not set', async () => {
    await renderCard();
    expect(codeLine()).toHaveTextContent(/^A-12$/);
  });

  it('shows the price range and the total stock', async () => {
    await renderCard();
    expect(screen.getByText('NPR 1,500')).toBeInTheDocument();
    expect(screen.getByText('NPR 1,800')).toBeInTheDocument();
    expect(screen.getByText('3 in stock · 2 variants')).toBeInTheDocument();
  });

  it('opens the product: one link, to its own page', async () => {
    await renderCard();
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'Cotton kurta' })).toHaveAttribute(
      'href',
      '/products/p1',
    );
  });

  it('shows the whole-product photo, else the first colour photo', async () => {
    const photo = (id: string, colour: string) => ({
      id,
      colour,
      url: `/media/${id}.webp`,
      thumbUrl: `/media/${id}-thumb.webp`,
      width: 1200,
      height: 1600,
    });
    await renderCard({ ...product, photos: [photo('maroon', 'Maroon'), photo('all', '')] });
    // Decorative (the name is next to it), so it has an empty alt and no image role.
    const img = document.querySelector('img');
    expect(img).toHaveAttribute('src', '/media/all-thumb.webp');
    expect(img).toHaveAttribute('alt', '');
  });
});
