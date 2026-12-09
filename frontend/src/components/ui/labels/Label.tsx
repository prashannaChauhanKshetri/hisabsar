import { Barcode } from '@/components/ui/Barcode';
import { formatNpr } from '@/lib/money';

import { LABEL_PADDING_MM, type LabelPreset } from './presets';

/** What one price tag shows: one variant of a product. */
export interface LabelItem {
  variantId: string;
  barcode: string;
  name: string;
  code: string;
  size: string;
  colour: string;
  priceNpr: number;
}

interface LabelProps {
  item: LabelItem;
  preset: LabelPreset;
  shopName: string;
}

/**
 * One label at its real size, in millimetres, for the printer and the on-screen preview alike.
 * Text sizes follow the label height (designed at 25 mm). Always black on white: it is paper.
 */
export function Label({ item, preset, shopName }: LabelProps) {
  const k = preset.heightMm / 25;
  const mm = (n: number) => `${String(Math.round(n * k * 100) / 100)}mm`;
  const { fields } = preset;
  const sizeColour = [item.size, item.colour].filter(Boolean).join(' · ');
  const line = { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } as const;

  // Printed in English, with English digits, whatever the screen's language (like bills).
  return (
    <div
      lang="en"
      style={{
        width: `${String(preset.widthMm)}mm`,
        height: `${String(preset.heightMm)}mm`,
        padding: `${String(LABEL_PADDING_MM)}mm`,
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        background: 'white',
        color: 'black',
        fontFamily: 'Inter, sans-serif',
        lineHeight: 1.15,
        overflow: 'hidden',
      }}
    >
      {fields.shop && <div style={{ ...line, fontSize: mm(1.9), fontWeight: 600 }}>{shopName}</div>}
      {fields.name && <div style={{ ...line, fontSize: mm(2.5) }}>{item.name}</div>}
      {(fields.sizeColour || fields.code) && (
        <div style={{ ...line, fontSize: mm(2.2) }}>
          {[fields.code ? item.code : '', fields.sizeColour ? sizeColour : '']
            .filter(Boolean)
            .join('  ')}
        </div>
      )}
      <div style={{ flex: 1, minHeight: mm(5), display: 'flex', alignItems: 'flex-end' }}>
        <Barcode value={item.barcode} height="100%" />
      </div>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'baseline',
          gap: mm(1),
        }}
      >
        <span style={{ fontSize: mm(2), letterSpacing: '0.05em' }}>{item.barcode}</span>
        {fields.price && (
          <span style={{ fontSize: mm(3.4), fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
            {formatNpr(item.priceNpr)}
          </span>
        )}
      </div>
    </div>
  );
}
