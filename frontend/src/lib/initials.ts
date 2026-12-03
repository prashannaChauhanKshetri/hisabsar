/** "Femina" → "F", "Femina Fashion" → "FF". Mantine's own initials take two letters of one word. */
export function shopInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word.charAt(0))
    .join('')
    .toUpperCase();
}
