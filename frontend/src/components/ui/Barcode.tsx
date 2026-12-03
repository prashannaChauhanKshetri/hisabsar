import { code128Widths, QUIET_ZONE } from '@/lib/code128';

interface BarcodeProps {
  /** What the scanner should read, e.g. the variant's 8-digit barcode. */
  value: string;
  /** CSS height, e.g. "8mm" on a label. The width fills the parent. */
  height: string;
}

/**
 * A Code 128 barcode as SVG, sized by its parent. Bars are in "modules" (the thinnest bar), so it
 * stays exact at any print size; crispEdges stops the printer driver from blurring bar edges.
 * Black on white always, whatever the theme: scanners need the contrast.
 */
export function Barcode({ value, height }: BarcodeProps) {
  const widths = code128Widths(value);
  const total = widths.reduce((a, b) => a + b, 0) + 2 * QUIET_ZONE;
  const bars: { x: number; w: number }[] = [];
  let x = QUIET_ZONE;
  widths.forEach((w, i) => {
    if (i % 2 === 0) bars.push({ x, w });
    x += w;
  });
  return (
    <svg
      role="img"
      aria-label={value}
      viewBox={`0 0 ${String(total)} 10`}
      preserveAspectRatio="none"
      shapeRendering="crispEdges"
      style={{ display: 'block', width: '100%', height, background: 'white' }}
    >
      {bars.map((bar) => (
        <rect key={bar.x} x={bar.x} y={0} width={bar.w} height={10} fill="black" />
      ))}
    </svg>
  );
}
