import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';

import classes from './bill.module.css';

/** What goes to the 80 mm printer: a bill, a return slip or a day summary. Hidden on screen; a
 * portal into <body>, so the print CSS can hide everything else. */
export function PrintSheet({ children }: { children: ReactNode }) {
  return createPortal(
    <div data-print-root className={classes.printRoot}>
      <style>{'@page { size: 80mm auto; margin: 4mm; }'}</style>
      {children}
    </div>,
    document.body,
  );
}
