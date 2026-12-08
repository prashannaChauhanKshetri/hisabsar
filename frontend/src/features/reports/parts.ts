import { useTranslation } from 'react-i18next';

import { toNepaliDigits } from '@/lib/digits';
import { usePreferences } from '@/lib/preferences';

/** How many sizes and colours a design's row names before "+3 more". */
const PARTS_SHOWN = 4;

export interface Part {
  size: string;
  colour: string;
  count: number;
}

/** A design's sizes and colours with their pieces: "M Maroon 3, L Maroon 1, +2 more". */
export function usePartsText() {
  const { t } = useTranslation();
  const { nepaliDigits } = usePreferences();
  const digits = (text: string) => (nepaliDigits ? toNepaliDigits(text) : text);
  return (parts: Part[]) => {
    const shown = parts
      .slice(0, PARTS_SHOWN)
      .map((p) => digits([p.size, p.colour, String(p.count)].filter(Boolean).join(' ')));
    const more = parts.length - PARTS_SHOWN;
    if (more > 0) shown.push(digits(t('reports.morePieces', { count: more })));
    return shown.join(', ');
  };
}

/** "IK-103 · Indian Kurtha": what tells a design apart, under its name. */
export const designText = (code: string, category: string) =>
  [code, category].filter(Boolean).join(' · ');
