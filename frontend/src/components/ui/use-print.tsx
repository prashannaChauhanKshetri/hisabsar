import { type ReactNode, useState } from 'react';
import { flushSync } from 'react-dom';

import { type PrintPage, PrintSheet } from './PrintSheet';

/** The logo, loaded: printing at once would leave it out. Offline it may never come (1 s). */
async function logoReady() {
  const logo = document.querySelector<HTMLImageElement>('[data-print-root] img');
  if (!logo) return;
  const timeout = new Promise((resolve) => setTimeout(resolve, 1000));
  await Promise.race([logo.decode().catch(() => undefined), timeout]);
}

/** Print one thing, on the 80 mm roll unless told A4. Render `sheet` anywhere: only it goes to the
 * printer. */
export function usePrint<T>(render: (item: T) => ReactNode, page: PrintPage = 'roll') {
  const [printing, setPrinting] = useState<{ item: T } | null>(null);

  const print = async (item: T) => {
    flushSync(() => {
      setPrinting({ item });
    });
    await logoReady();
    window.addEventListener(
      'afterprint',
      () => {
        setPrinting(null);
      },
      { once: true },
    );
    window.print();
  };

  const sheet = printing ? <PrintSheet page={page}>{render(printing.item)}</PrintSheet> : null;
  return { print, sheet };
}
