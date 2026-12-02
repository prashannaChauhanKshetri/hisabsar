import { createFileRoute, redirect, useRouter } from '@tanstack/react-router';

import { LanguageToggle } from '@/app/shell/LanguageToggle';
import { LoginScreen } from '@/features/auth/LoginScreen';
import { safeRedirect } from '@/features/auth/safe-redirect';
import { sessionQueryOptions } from '@/features/auth/session';
import { getDemoLogin } from '@/lib/dev-demo';

interface LoginSearch {
  redirect?: string;
}

export const Route = createFileRoute('/login')({
  validateSearch: (search: Record<string, unknown>): LoginSearch =>
    typeof search.redirect === 'string' ? { redirect: search.redirect } : {},
  beforeLoad: async ({ context, search }) => {
    // Already logged in (e.g. back button after login): go on instead of showing the form again.
    const session = await context.queryClient.query(sessionQueryOptions()).catch(() => null);
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- TanStack Router's API
    if (session) throw redirect({ href: safeRedirect(search.redirect) });
  },
  component: LoginRoute,
});

function LoginRoute() {
  const router = useRouter();
  const { redirect: target } = Route.useSearch();
  const demo = getDemoLogin(); // dev only; undefined in production
  return (
    <LoginScreen
      corner={<LanguageToggle />}
      {...(demo ? { demo } : {})}
      onLoggedIn={() => {
        void router.navigate({ href: safeRedirect(target), replace: true });
      }}
    />
  );
}
