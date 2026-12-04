import { lazy, Suspense, useState } from 'react';

import { SyncBadge } from '@/components/ui/SyncBadge';

// Loaded when first opened, so back-office pages do not carry the Sell code.
const WaitingBills = lazy(async () => {
  const { WaitingBills: component } = await import('@/features/sell/WaitingBills');
  return { default: component };
});

/** The sync icon in the top bar; pressing it lists the bills not settled with the server yet. */
export function SyncButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <SyncBadge
        onClick={() => {
          setOpen(true);
        }}
      />
      {open && (
        <Suspense>
          <WaitingBills
            onClose={() => {
              setOpen(false);
            }}
          />
        </Suspense>
      )}
    </>
  );
}
