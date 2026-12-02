// Self-hosted fonts (plan §12.3). Bundled with the app, not loaded from Google Fonts, because the
// counter must work offline and the CSP only allows our own origin.
//
// Inter has no Devanagari glyphs, so in the font stack "Inter Variable, Mukta" the browser draws
// English with Inter and Nepali with Mukta — mixed text like "Rs 1,250 — कुर्ता" renders in one line.
// Each Mukta file declares a unicode-range, so Devanagari files download only when Nepali text appears.
import '@fontsource-variable/inter';
import '@fontsource/mukta/400.css';
import '@fontsource/mukta/500.css';
import '@fontsource/mukta/600.css';
import '@fontsource/mukta/700.css';
