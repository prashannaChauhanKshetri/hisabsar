import {
  Anchor,
  Box,
  Button,
  Center,
  Group,
  Paper,
  PasswordInput,
  PinInput,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { isEmail, isNotEmpty, useForm } from '@mantine/form';
import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type ReactNode, type SubmitEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { getAuthMeQueryKey, useAuthLogin, useAuthVerifyOtp } from '@/api/hisabsar';
import { hs } from '@/app/tokens';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { ApiError } from '@/lib/api-client';
import { tenantSlugFromHost } from '@/lib/tenant';

const OTP_LENGTH = 6;

interface LoginScreenProps {
  onLoggedIn: () => void;
  /** Slot for page-level controls such as the language switch. */
  corner?: ReactNode;
  /** Dev only: demo credentials behind "Fill in" buttons, so manual checks never fail on typos. */
  demo?: { email: string; password: string; otp: string };
}

/** Translatable message for any login error, from its stable problem code. */
function useErrorMessage(error: unknown): string | null {
  const { t } = useTranslation();
  if (!error) return null;
  const code = error instanceof ApiError ? error.code : 'unknown';
  return t(`auth.errors.${code}`);
}

/**
 * Two steps on one screen: email + password, then the 6-digit TOTP code (owners always have 2FA,
 * plan §10.2). One URL, so the 2FA step can never be opened without a pending login.
 */
export function LoginScreen({ onLoggedIn, corner, demo }: LoginScreenProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [step, setStep] = useState<'password' | 'otp'>('password');
  const [otp, setOtp] = useState('');
  const [capsLock, setCapsLock] = useState(false);
  const pinRef = useRef<HTMLDivElement>(null);
  const shop = tenantSlugFromHost(window.location.hostname) ?? '';

  const login = useAuthLogin();
  const verify = useAuthVerifyOtp();
  const loginError = useErrorMessage(login.error);
  const verifyError = useErrorMessage(verify.error);

  const form = useForm({
    mode: 'uncontrolled',
    initialValues: { email: '', password: '' },
    validate: {
      email: isEmail(t('auth.emailInvalid')),
      password: isNotEmpty(t('auth.passwordRequired')),
    },
  });

  const submitPassword = form.onSubmit((values) => {
    login.mutate(
      { data: values },
      {
        onSuccess: ({ next }) => {
          if (next === 'otp') {
            setStep('otp');
            return;
          }
          void queryClient.invalidateQueries({ queryKey: getAuthMeQueryKey() }).then(onLoggedIn);
        },
      },
    );
  });

  const submitOtp = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (otp.length !== OTP_LENGTH) return;
    verify.mutate(
      { data: { code: otp } },
      {
        onSuccess: (session) => {
          // The guard reads this cache entry, so the next page renders without another request.
          queryClient.setQueryData(getAuthMeQueryKey(), session);
          onLoggedIn();
        },
        onError: (error) => {
          setOtp('');
          // Back to the first box, so the owner can type the new code straight away.
          pinRef.current?.querySelector('input')?.focus();
          // The pending login expired on the server: only a fresh password step can help.
          if (error instanceof ApiError && error.code === 'not_authenticated') startOver();
        },
      },
    );
  };

  function startOver() {
    setStep('password');
    setOtp('');
    verify.reset();
  }

  return (
    <Box mih="100dvh" bg={hs('bg')} p="md">
      <Group justify="flex-end">{corner}</Group>
      <Center mih="80dvh">
        <Paper withBorder radius="xl" p="xl" w="100%" maw="26rem" bg={hs('surface')}>
          <Stack gap="lg">
            <Stack gap={4}>
              <Text fw={700} size="lg">
                {t('app.name')}
              </Text>
              <Title order={3}>{step === 'password' ? t('auth.title') : t('auth.otpTitle')}</Title>
              <Text c={hs('text2')}>
                {step === 'password' ? t('auth.subtitle', { shop }) : t('auth.otpHelp')}
              </Text>
            </Stack>

            {step === 'password' ? (
              <form onSubmit={submitPassword} noValidate>
                <Stack gap="md">
                  {loginError && <ErrorAlert>{loginError}</ErrorAlert>}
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
            ) : (
              <form onSubmit={submitOtp}>
                <Stack gap="md">
                  {verifyError && <ErrorAlert>{verifyError}</ErrorAlert>}
                  <div ref={pinRef}>
                    <PinInput
                      length={OTP_LENGTH}
                      type="number"
                      oneTimeCode
                      // The password form just disappeared: without moving focus here, keyboard and
                      // screen-reader users would be left on nothing. This is a deliberate exception.
                      // eslint-disable-next-line jsx-a11y/no-autofocus
                      autoFocus
                      ariaLabel={t('auth.otpLabel')}
                      value={otp}
                      onChange={setOtp}
                    />
                  </div>
                  {/* No auto-submit on the 6th digit: the user stays in control (plan §12.5 rule 7). */}
                  <Button
                    type="submit"
                    fullWidth
                    disabled={otp.length !== OTP_LENGTH}
                    loading={verify.isPending}
                  >
                    {t('auth.verify')}
                  </Button>
                  {demo && (
                    <Button
                      variant="default"
                      fullWidth
                      onClick={() => {
                        setOtp(demo.otp);
                      }}
                    >
                      {t('auth.demoFillCode')}
                    </Button>
                  )}
                  <Anchor component="button" type="button" onClick={startOver} size="sm">
                    {t('auth.back')}
                  </Anchor>
                </Stack>
              </form>
            )}
          </Stack>
        </Paper>
      </Center>
    </Box>
  );
}
