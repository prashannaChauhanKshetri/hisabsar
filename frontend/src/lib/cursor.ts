/** The API's `next` link carries the cursor for the following page. */
export function cursorOf(nextUrl: string | null | undefined): string | undefined {
  if (!nextUrl) return undefined;
  return new URL(nextUrl, window.location.origin).searchParams.get('cursor') ?? undefined;
}
