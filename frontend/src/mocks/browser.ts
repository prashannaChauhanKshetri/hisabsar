import { setupWorker } from 'msw/browser';

import { handlers } from './handlers';

/** Dev only: started from main.tsx before the app renders. */
export const worker = setupWorker(...handlers);
