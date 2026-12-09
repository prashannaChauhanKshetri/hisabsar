// Phase 3C: the Nepali strings are Nepali. A string copied from en.ts and not translated, or an
// English word left in a sentence, fails here. Words kept in English on purpose are listed in KEPT,
// each for a reason: what Nepali shops say, what the screen or the print window shows, or a name.

import { en } from './en';
import { ne } from './ne';

const KEPT = new Set([
  // What shops say and see on their phones and QR stands.
  'QR',
  'Fonepay',
  'NPR',
  'Excel',
  'Google',
  'Sheets',
  // File types and sizes, as the file picker shows them.
  'CSV',
  'csv',
  'xlsx',
  'UTF',
  'JPG',
  'PNG',
  'WebP',
  'MB',
  'mm',
  // Keys printed on the keyboard, and the print window's own English labels.
  'Caps',
  'Lock',
  'Enter',
  'margin',
  'None',
  'scale',
  // Examples: a design code, fabrics as written on the supplier's bill, a misspelt colour.
  'A',
  'Cotton',
  'Rayon',
  'Georgette',
  'Maroom',
  // The demo button, shown only on a developer's machine.
  'dev',
]);

interface Tree {
  [key: string]: string | Tree;
}

function leaves(tree: Tree, path = ''): [string, string][] {
  return Object.entries(tree).flatMap(([key, value]) =>
    typeof value === 'string'
      ? [[`${path}${key}`, value] as [string, string]]
      : leaves(value, `${path}${key}.`),
  );
}

/** Latin words in a string, leaving out {{placeholders}} and <tags> (they are not shown). */
function latinWords(text: string): string[] {
  const shown = text.replace(/\{\{[^}]*\}\}/g, '').replace(/<\/?[a-z]+>/g, '');
  return shown.match(/[A-Za-z]+/g) ?? [];
}

describe('Nepali strings', () => {
  it('have no English words except the ones kept on purpose', () => {
    const found = leaves(ne as Tree).flatMap(([key, text]) =>
      latinWords(text)
        .filter((word) => !KEPT.has(word))
        .map((word) => `${key}: ${word}`),
    );
    expect(found).toEqual([]);
  });

  it('are not English strings copied over', () => {
    const english = new Map(leaves(en));
    const copied = leaves(ne as Tree).filter(
      ([key, text]) => text === english.get(key) && latinWords(text).some((w) => !KEPT.has(w)),
    );
    expect(copied).toEqual([]);
  });

  it('is caught: an English sentence is found', () => {
    expect(latinWords('बिल {{number}} saved').filter((w) => !KEPT.has(w))).toEqual(['saved']);
    expect(latinWords('<num>{{example}}</num> QR')).toEqual(['QR']);
  });
});
