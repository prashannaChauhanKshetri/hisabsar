import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';

import classes from './bill.module.css';

export type PrintPage = 'roll' | 'a4';

const PAGE: Record<PrintPage, string> = {
  roll: '@page { size: 80mm auto; margin: 4mm; }',
  a4: '@page { size: A4; margin: 14mm; }',
};

/** What goes to the printer: a bill, a return slip or a day summary on the 80 mm roll, or a page
 * on A4 (a customer's statement). Hidden on screen; a portal into <body>, so the print CSS can hide
 * everything else. */
export function PrintSheet({ children, page = 'roll' }: { children: ReactNode; page?: PrintPage }) {
  return createPortal(
    <div data-print-root className={classes.printRoot}>
      <style>{PAGE[page]}</style>
      {children}
    </div>,
    document.body,
  );
}
