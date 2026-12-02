// Nepali UI strings. Drafts until reviewed by a native speaker (docs/questions.md, Q1).
import type { en } from './en';

/** Same shape as `en`, every leaf a string: a missing or extra key is a type error. */
type Messages<T> = { [K in keyof T]: T[K] extends string ? string : Messages<T[K]> };

export const ne: Messages<typeof en> = {
  app: {
    name: 'हिसाबसार',
  },
};
