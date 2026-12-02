// Runs before React to set the colour scheme, so a dark-mode user never sees a white flash.
// A separate file, not an inline <script>, because the CSP allows scripts from 'self' only
// (plan §15, Caddyfile). Must use the same storage key as src/app/providers.tsx.
(function () {
  var stored = null;
  try {
    stored = window.localStorage.getItem('hs-color-scheme');
  } catch (_) {
    /* storage blocked: fall back to the system setting */
  }
  var scheme =
    stored === 'light' || stored === 'dark'
      ? stored
      : window.matchMedia('(prefers-color-scheme: dark)').matches
        ? 'dark'
        : 'light';
  document.documentElement.setAttribute('data-mantine-color-scheme', scheme);
})();
