import { tenantSlugFromHost } from './tenant';

describe('tenantSlugFromHost', () => {
  it.each([
    ['femina.hisabsar.com', 'femina'],
    ['FEMINA.hisabsar.com', 'femina'],
    ['femina.localhost', 'femina'],
    ['shree-ganesh.hisabsar.com', 'shree-ganesh'],
  ])('%s → %s', (host, slug) => {
    expect(tenantSlugFromHost(host)).toBe(slug);
  });

  it.each([
    'hisabsar.com', // marketing site
    'app.hisabsar.com', // login, not a shop
    'www.hisabsar.com',
    'localhost',
    '127.0.0.1',
    '-bad.hisabsar.com',
  ])('%s is not a shop', (host) => {
    expect(tenantSlugFromHost(host)).toBeNull();
  });
});
