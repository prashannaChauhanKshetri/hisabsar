// A link on TikTok's own site over https, as the server accepts it (apps/catalog/online.py):
// a profile, a video, or a short link from the app's Share button (vm., vt.).

const HOSTS = /^((www|m|vm|vt)\.)?tiktok\.com$/;

export function isTikTokUrl(value: string): boolean {
  try {
    const url = new URL(value.trim());
    return url.protocol === 'https:' && HOSTS.test(url.hostname);
  } catch {
    return false;
  }
}
