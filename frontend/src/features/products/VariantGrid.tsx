import { NumberInput, Stack, Table, Text } from '@mantine/core';
import { useTranslation } from 'react-i18next';

import { hs } from '@/app/tokens';
import { MoneyInput } from '@/components/ui/MoneyInput';

import { type Cell, cellKey } from './variant-grid';

interface VariantGridProps {
  sizes: string[];
  colours: string[];
  cells: Record<string, Cell>;
  onChange: (key: string, cell: Cell) => void;
  /** Cells the product already has (when adding sizes or colours later): shown, not editable. */
  existing?: Set<string>;
}

/**
 * Colours down, sizes across, as a shop owner writes it in the notebook. Each cell takes the
 * selling price and today's stock. No sizes and no colours = one row for a single item.
 */
export function VariantGrid({ sizes, colours, cells, onChange, existing }: VariantGridProps) {
  const { t } = useTranslation();
  const columns = sizes.length ? sizes : [''];
  const rows = colours.length ? colours : [''];

  return (
    <Table.ScrollContainer minWidth={columns.length * 176 + 120}>
      <Table withTableBorder withColumnBorders verticalSpacing="sm">
        <Table.Thead>
          <Table.Tr>
            <Table.Th scope="col">{colours.length ? t('products.colours') : ''}</Table.Th>
            {columns.map((size) => (
              <Table.Th key={size} scope="col">
                {size || t('products.single')}
              </Table.Th>
            ))}
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {rows.map((colour) => (
            <Table.Tr key={colour}>
              <Table.Th scope="row">
                <Text fw={600}>{colour || t('products.single')}</Text>
              </Table.Th>
              {columns.map((size) => {
                const key = cellKey(size, colour);
                const cell = cells[key] ?? { priceNpr: null, openingQty: null };
                const where = [colour, size].filter(Boolean).join(' ');
                if (existing?.has(key)) {
                  return (
                    <Table.Td key={key}>
                      <Text size="sm" c={hs('text3')}>
                        {t('products.alreadyAdded')}
                      </Text>
                    </Table.Td>
                  );
                }
                return (
                  <Table.Td key={key}>
                    <Stack gap="xs">
                      <MoneyInput
                        aria-label={`${t('products.price')} ${where}`.trim()}
                        placeholder={t('products.price')}
                        value={cell.priceNpr}
                        onChange={(priceNpr) => {
                          onChange(key, { ...cell, priceNpr });
                        }}
                      />
                      <NumberInput
                        aria-label={`${t('products.qty')} ${where}`.trim()}
                        placeholder={t('products.qty')}
                        allowDecimal={false}
                        allowNegative={false}
                        min={0}
                        max={100_000}
                        clampBehavior="strict"
                        hideControls
                        className="hs-num"
                        value={cell.openingQty ?? ''}
                        onChange={(v) => {
                          onChange(key, { ...cell, openingQty: typeof v === 'number' ? v : null });
                        }}
                      />
                    </Stack>
                  </Table.Td>
                );
              })}
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Table.ScrollContainer>
  );
}
