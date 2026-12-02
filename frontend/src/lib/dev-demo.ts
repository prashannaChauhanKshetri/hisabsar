// Dev-only demo login for the "Fill in" buttons on the login screen.
// Set by main.tsx after it starts the mock API (a dynamic import that only runs in dev), so the
// demo credentials never reach a production bundle. Do not import src/mocks from app code instead:
// a static import ships the fixtures even behind an import.meta.env.DEV check.

export interface DemoLogin {
  email: string;
  password: string;
  otp: string;
}

let demoLogin: DemoLogin | undefined;

export function setDemoLogin(login: DemoLogin): void {
  demoLogin = login;
}

/** The demo owner in dev; undefined in production. */
export function getDemoLogin(): DemoLogin | undefined {
  return demoLogin;
}
