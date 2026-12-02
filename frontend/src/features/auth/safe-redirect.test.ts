import { safeRedirect } from './safe-redirect';

describe('safeRedirect', () => {
  it.each(['/bills', '/stock?filter=low', '/reports#top', '/'])(
    'keeps the in-app path %s',
    (path) => {
      expect(safeRedirect(path)).toBe(path);
    },
  );

  it.each([
    undefined,
    '',
    'bills',
    'https://evil.example',
    '//evil.example/login',
    '/\\evil.example',
    'javascript:alert(1)',
    '/login',
    '/login?redirect=/bills',
  ])('sends %s home instead', (target) => {
    expect(safeRedirect(target)).toBe('/');
  });
});
