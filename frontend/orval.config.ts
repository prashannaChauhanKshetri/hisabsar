import { defineConfig } from 'orval';

// `make client` → src/api/ (typed TanStack Query hooks + schema types). Never edit src/api by hand;
// change openapi.yaml (now) or the Django serializers (Phase 0b) and regenerate (ADR 0001).
export default defineConfig({
  hisabsar: {
    input: './openapi.yaml',
    output: {
      mode: 'split',
      target: 'src/api/hisabsar.ts',
      schemas: 'src/api/model',
      client: 'react-query',
      httpClient: 'fetch',
      clean: true,
      override: {
        // All requests go through our fetch wrapper: cookies, CSRF, problem+json errors.
        mutator: { path: 'src/lib/api-client.ts', name: 'apiFetch' },
        // Hooks return the body only; errors are thrown as ApiError by the mutator.
        fetch: { includeHttpResponseReturnType: false },
        query: { signal: true },
      },
    },
  },
});
