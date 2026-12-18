// Label sizes and what each label shows, saved on this device (localStorage). A label printer is
// attached to one computer, so its settings belong to that computer, like the calendar choice.
// Works offline and needs nothing from the server.

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { code128Modules } from '@/lib/code128';

export interface LabelFields {
  shop: boolean;
  name: boolean;
  sizeColour: boolean;
  price: boolean;
  /** The design code, e.g. A-12, in small print. */
  code: boolean;
}

export interface LabelPreset {
  id: string;
  name: string;
  widthMm: number;
  heightMm: number;
  /** Labels side by side on the roll (2 for a "2-up" roll). */
  columns: number;
  /** Gap between labels side by side, in mm. */
  gapMm: number;
  fields: LabelFields;
}

const ALL_FIELDS: LabelFields = {
  shop: true,
  name: true,
  sizeColour: true,
  price: true,
  code: false,
};

export type PrintOrientation = 'normal' | 'rotate90';

/** The sizes most small shops' label rolls come in (phase 1 plan, 1B). Cannot be deleted. */
export const BUILT_IN_PRESETS: readonly LabelPreset[] = [
  {
    id: 'builtin-38x25',
    name: '38 × 25 mm',
    widthMm: 38,
    heightMm: 25,
    columns: 1,
    gapMm: 0,
    fields: ALL_FIELDS,
  },
  {
    id: 'builtin-50x25',
    name: '50 × 25 mm',
    widthMm: 50,
    heightMm: 25,
    columns: 1,
    gapMm: 0,
    fields: { ...ALL_FIELDS, code: true },
  },
  {
    id: 'builtin-70x30',
    name: '70 × 30 mm',
    widthMm: 70,
    heightMm: 30,
    columns: 1,
    gapMm: 0,
    fields: { ...ALL_FIELDS, code: true },
  },
];

/** Limits for custom sizes: what label printers and rolls actually come in. */
export const LIMITS = {
  widthMm: { min: 20, max: 110 },
  heightMm: { min: 10, max: 80 },
  columns: { min: 1, max: 4 },
  gapMm: { min: 0, max: 10 },
} as const;

/** Inner margin of a label, mm: label printers cannot print right to the edge. */
export const LABEL_PADDING_MM = 1.5;

/** Below this module width (thinnest bar), cheap scanners start to miss barcodes. */
export const MIN_MODULE_MM = 0.25;

/** One printed "page": a row of labels across the roll. */
export function pageSizeMm(preset: LabelPreset): { width: number; height: number } {
  return {
    width: preset.columns * preset.widthMm + (preset.columns - 1) * preset.gapMm,
    height: preset.heightMm,
  };
}

/** How wide the thinnest bar will print, in mm, for this barcode on this label. */
export function moduleWidthMm(preset: LabelPreset, barcode: string): number {
  return (preset.widthMm - 2 * LABEL_PADDING_MM) / code128Modules(barcode);
}

/** Group labels into printed rows of `columns`; the last row may be short. */
export function rows<T>(labels: T[], columns: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < labels.length; i += columns) out.push(labels.slice(i, i + columns));
  return out;
}

interface LabelPresetState {
  custom: LabelPreset[];
  selectedId: string;
  printOrientation: PrintOrientation;
  select: (id: string) => void;
  setPrintOrientation: (orientation: PrintOrientation) => void;
  /** Add or replace a custom preset (built-ins are fixed). */
  save: (preset: LabelPreset) => void;
  remove: (id: string) => void;
}

export const useLabelPresets = create<LabelPresetState>()(
  persist(
    (set) => ({
      custom: [],
      selectedId: BUILT_IN_PRESETS[0]?.id ?? '',
      printOrientation: 'normal',
      select: (selectedId) => {
        set({ selectedId });
      },
      setPrintOrientation: (printOrientation) => {
        set({ printOrientation });
      },
      save: (preset) => {
        if (preset.id.startsWith('builtin-')) return;
        set((s) => ({
          custom: s.custom.some((p) => p.id === preset.id)
            ? s.custom.map((p) => (p.id === preset.id ? preset : p))
            : [...s.custom, preset],
          selectedId: preset.id,
        }));
      },
      remove: (id) => {
        set((s) => ({
          custom: s.custom.filter((p) => p.id !== id),
          selectedId: s.selectedId === id ? (BUILT_IN_PRESETS[0]?.id ?? '') : s.selectedId,
        }));
      },
    }),
    // Bump `version` and add `migrate` if the stored shape ever changes.
    {
      name: 'hs-label-presets',
      version: 2,
      migrate: (persisted) => {
        const state =
          persisted && typeof persisted === 'object'
            ? (persisted as Partial<LabelPresetState>)
            : {};
        return {
          custom: Array.isArray(state.custom) ? state.custom : [],
          selectedId:
            typeof state.selectedId === 'string'
              ? state.selectedId
              : (BUILT_IN_PRESETS[0]?.id ?? ''),
          printOrientation: state.printOrientation === 'rotate90' ? 'rotate90' : 'normal',
        };
      },
    },
  ),
);

/** Every preset, built-ins first, and the selected one (falls back to the first built-in). */
export function usePresets(): { all: LabelPreset[]; selected: LabelPreset } {
  const custom = useLabelPresets((s) => s.custom);
  const selectedId = useLabelPresets((s) => s.selectedId);
  const all = [...BUILT_IN_PRESETS, ...custom];
  const selected = all.find((p) => p.id === selectedId) ?? all[0];
  if (!selected) throw new Error('No label presets');
  return { all, selected };
}
