// The app's modules, in sidebar order (plan §12.6). Sidebar, phone tabs and the Ctrl+K palette all
// read this list, so a module is added in one place.

import {
  IconBarcode,
  IconBuildingWarehouse,
  IconCash,
  IconCashRegister,
  IconChartBar,
  IconHome,
  IconPackages,
  IconReceipt,
  IconSettings,
  IconShirt,
  IconTruckDelivery,
  IconUsers,
  IconWorldWww,
  type Icon,
} from '@tabler/icons-react';

export type ModuleKey =
  | 'home'
  | 'sell'
  | 'bills'
  | 'products'
  | 'stock'
  | 'labels'
  | 'purchases'
  | 'customers'
  | 'suppliers'
  | 'cash'
  | 'reports'
  | 'catalog'
  | 'settings';

export interface AppModule {
  key: ModuleKey;
  to:
    | '/'
    | '/sell'
    | '/bills'
    | '/products'
    | '/stock'
    | '/labels'
    | '/purchases'
    | '/customers'
    | '/suppliers'
    | '/cash'
    | '/reports'
    | '/catalog'
    | '/settings';
  icon: Icon;
  /** Plan §16 phase in which the module is built. Shown on its placeholder until then. */
  phase: number;
  /** Sidebar group: the shop's daily work, or "Others" (reference layout). */
  group: 'main' | 'others';
}

export const modules: readonly AppModule[] = [
  { key: 'home', to: '/', icon: IconHome, phase: 2, group: 'main' },
  { key: 'sell', to: '/sell', icon: IconCashRegister, phase: 1, group: 'main' },
  { key: 'bills', to: '/bills', icon: IconReceipt, phase: 1, group: 'main' },
  { key: 'products', to: '/products', icon: IconShirt, phase: 1, group: 'main' },
  { key: 'stock', to: '/stock', icon: IconPackages, phase: 1, group: 'main' },
  { key: 'labels', to: '/labels', icon: IconBarcode, phase: 1, group: 'main' },
  { key: 'purchases', to: '/purchases', icon: IconTruckDelivery, phase: 2, group: 'main' },
  { key: 'customers', to: '/customers', icon: IconUsers, phase: 2, group: 'main' },
  { key: 'suppliers', to: '/suppliers', icon: IconBuildingWarehouse, phase: 2, group: 'main' },
  { key: 'cash', to: '/cash', icon: IconCash, phase: 1, group: 'main' },
  { key: 'reports', to: '/reports', icon: IconChartBar, phase: 2, group: 'main' },
  { key: 'catalog', to: '/catalog', icon: IconWorldWww, phase: 4, group: 'main' },
  { key: 'settings', to: '/settings', icon: IconSettings, phase: 1, group: 'others' },
];

/** Phone bottom tabs (plan §12.6). Everything else is under "More". */
export const phoneTabs: readonly ModuleKey[] = ['home', 'sell', 'stock', 'bills'];

export function moduleByKey(key: ModuleKey): AppModule {
  const found = modules.find((m) => m.key === key);
  if (!found) throw new Error(`Unknown module ${key}`);
  return found;
}
