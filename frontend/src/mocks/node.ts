import { setupServer } from 'msw/node';

import { handlers } from './handlers';

/** Vitest: the same handlers the browser uses in dev. */
export const server = setupServer(...handlers);
