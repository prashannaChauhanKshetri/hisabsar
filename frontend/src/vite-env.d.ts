/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

interface ImportMetaEnv {
  /** "off" in dev → use the real Django API (via the Vite proxy) instead of the mock (MSW). */
  readonly VITE_API_MOCK?: 'on' | 'off';
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
