// Tests for our own lint rules: a rule that silently passes everything is worse than no rule.
import path from 'node:path';

import { RuleTester } from 'eslint';

import plugin from './hisabsar-plugin.js';

const SRC = path.resolve(import.meta.dirname, '..', 'src');
const file = (rel) => path.join(SRC, rel);

const tester = new RuleTester({
  languageOptions: { ecmaVersion: 'latest', sourceType: 'module' },
});

tester.run('feature-boundaries', plugin.rules['feature-boundaries'], {
  valid: [
    { filename: file('features/sell/Cart.tsx'), code: "import { x } from './cart-store';" },
    {
      filename: file('features/sell/Cart.tsx'),
      code: "import { x } from '@/features/sell/cart-store';",
    },
    {
      filename: file('features/sell/Cart.tsx'),
      code: "import { MoneyText } from '@/components/ui/MoneyText';",
    },
    {
      filename: file('features/sell/Cart.tsx'),
      code: "import { formatNpr } from '../../lib/money';",
    },
    {
      filename: file('routes/sell.tsx'),
      code: "import { SellScreen } from '@/features/sell/SellScreen';",
    },
    { filename: file('features/sell/Cart.tsx'), code: "import { Button } from '@mantine/core';" },
  ],
  invalid: [
    {
      filename: file('features/sell/Cart.tsx'),
      code: "import { x } from '@/features/bills/BillList';",
      errors: [{ messageId: 'crossFeature' }],
    },
    {
      filename: file('features/sell/components/Cart.tsx'),
      code: "import { x } from '../../bills/BillList';",
      errors: [{ messageId: 'crossFeature' }],
    },
    {
      filename: file('features/sell/index.ts'),
      code: "export * from '../bills';",
      errors: [{ messageId: 'crossFeature' }],
    },
  ],
});

tester.run('no-raw-style-values', plugin.rules['no-raw-style-values'], {
  valid: [
    { code: "const c = 'var(--hs-primary)';" },
    { code: "const s = 'md';" },
    { code: "const bill = 'FEM-R1-8283-000124';" },
    { code: 'const size = rem(12);' },
  ],
  invalid: [
    { code: "const c = '#F3701E';", errors: [{ messageId: 'hex' }] },
    { code: "const w = '12px';", errors: [{ messageId: 'px' }] },
    { code: 'const p = `${a} 8px`;', errors: [{ messageId: 'px' }] },
  ],
});
