import {
  Box,
  Button,
  Center,
  Group,
  Paper,
  PasswordInput,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { isEmail, isNotEmpty, useForm } from '@mantine/form';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { getAuthMeQueryKey, useAuthLogin, useShopBrand } from '@/api/hisabsar';
import { hs } from '@/app/tokens';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { ShopAvatar } from '@/components/ui/ShopAvatar';
import { tenantSlugFromHost } from '@/lib/tenant';

interface LoginScreenProps {
  onLoggedIn: () => void;
  /** Dev only: demo credentials behind a "Fill in" button, so manual checks never fail on typos. */
  demo?: { email: string; password: string };
}

/**
 * Email + password login (no 2FA for now: ADR 0011). Errors come from the server's stable problem
 * codes and are shown translated, never as raw server text.
 */
export function LoginScreen({ onLoggedIn, demo }: LoginScreenProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [capsLock, setCapsLock] = useState(false);
  // The shop's own name and logo, public on purpose; the address's shop name until they arrive.
  const brand = useShopBrand({ query: { retry: false, staleTime: Infinity } });
  const shop = brand.data?.name ?? tenantSlugFromHost(window.location.hostname) ?? '';
  const login = useAuthLogin();

  const form = useForm({
    mode: 'uncontrolled',
    initialValues: { email: '', password: '' },
    validate: {
      email: isEmail(t('auth.emailInvalid')),
      password: isNotEmpty(t('auth.passwordRequired')),
    },
  });

  const submit = form.onSubmit((values) => {
    login.mutate(
      { data: values },
      {
        onSuccess: (session) => {
          // The route guard reads this cache entry, so the next page needs no extra request.
          queryClient.setQueryData(getAuthMeQueryKey(), session);
          onLoggedIn();
        },
      },
    );
  });

  // apiFetch only ever throws ApiError (orval's ErrorType), so the code is always there.
  const errorCode = login.error?.code ?? null;

  return (
    <Box mih="100dvh" bg={hs('bg')} p="md">
      <Center mih="80dvh">
        <Paper withBorder radius="xl" p="xl" w="100%" maw="26rem" bg={hs('surface')}>
          <Stack gap="lg">
            <BrandLogo height={36} />
            <Stack gap="xs">
              <Title order={3}>{t('auth.title')}</Title>
              <Group gap="xs" wrap="nowrap">
                {shop && <ShopAvatar name={shop} src={brand.data?.logoUrl ?? null} size={24} />}
                <Text c={hs('text2')}>{t('auth.subtitle', { shop })}</Text>
              </Group>
            </Stack>

            <form onSubmit={submit} noValidate>
              <Stack gap="md">
                {errorCode && <ErrorAlert>{t(`errors.${errorCode}`)}</ErrorAlert>}
                <TextInput
                  label={t('auth.email')}
                  type="email"
                  autoComplete="username"
                  required
                  key={form.key('email')}
                  {...form.getInputProps('email')}
                />
                <PasswordInput
                  label={t('auth.password')}
                  autoComplete="current-password"
                  visibilityToggleButtonProps={{ 'aria-label': t('auth.showPassword') }}
                  required
                  description={capsLock ? t('auth.capsLock') : undefined}
                  onKeyUp={(e) => {
                    setCapsLock(e.getModifierState('CapsLock'));
                  }}
                  key={form.key('password')}
                  {...form.getInputProps('password')}
                />
                <Button type="submit" fullWidth loading={login.isPending}>
                  {t('auth.signIn')}
                </Button>
                {demo && (
                  // Fills only; you still press Sign in (nothing auto-submits, plan §12.5 rule 7).
                  <Button
                    variant="default"
                    fullWidth
                    onClick={() => {
                      form.setValues({ email: demo.email, password: demo.password });
                    }}
                  >
                    {t('auth.demoFill')}
                  </Button>
                )}
              </Stack>
            </form>
          </Stack>
        </Paper>
      </Center>
    </Box>
  );
}
