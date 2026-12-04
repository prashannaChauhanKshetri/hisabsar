import { useState } from 'react';
import { flushSync } from 'react-dom';

import type { Shop } from '@/api/model';

import { BillPrint, type PrintedBill } from './BillPrint';

/** The bill's logo, loaded: printing at once would leave it out. Offline it may never come (1 s). */
async function logoReady() {
  const logo = document.querySelector<HTMLImageElement>('[data-print-root] img');
  if (!logo) return;
  const timeout = new Promise((resolve) => setTimeout(resolve, 1000));
  await Promise.race([logo.decode().catch(() => undefined), timeout]);
}

/** Print a bill. Render `sheet` anywhere: only it goes to the printer (bill.module.css). */
export function useBillPrint(shop: Shop | undefined) {
  const [printing, setPrinting] = useState<PrintedBill | null>(null);

  const print = async (bill: PrintedBill) => {
    flushSync(() => {
      setPrinting(bill);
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

  const sheet = printing && shop ? <BillPrint bill={printing} shop={shop} /> : null;
  return { print, sheet };
}
