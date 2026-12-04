/** The Nepali name when the screen is in Nepali and the product has one. */
export function localName(item: { name: string; nameNe: string }, language: string): string {
  return language === 'ne' && item.nameNe ? item.nameNe : item.name;
}
