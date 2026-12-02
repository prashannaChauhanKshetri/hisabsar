import { AppShell, Drawer, Stack, UnstyledButton } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { IconDots } from '@tabler/icons-react';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

import { moduleByKey, modules, phoneTabs } from '../navigation';
import classes from './BottomTabs.module.css';
import { RouterNavLink } from './RouterLinks';

/** Phone navigation: Home, Sell, Stock, Bills, and More (a bottom sheet with every other module). */
export function BottomTabs() {
  const { t } = useTranslation();
  const [moreOpen, more] = useDisclosure(false);
  const rest = modules.filter((m) => !phoneTabs.includes(m.key));

  return (
    <AppShell.Footer hiddenFrom="md">
      <nav className={classes.bar} aria-label={t('nav.label')}>
        {phoneTabs.map((key) => {
          const { to, icon: Icon } = moduleByKey(key);
          return (
            <Link key={key} to={to} activeOptions={{ exact: to === '/' }} className={classes.tab}>
              <Icon size={22} stroke={1.75} aria-hidden />
              {t(`nav.${key}`)}
            </Link>
          );
        })}
        <UnstyledButton className={classes.tab} onClick={more.open} aria-haspopup="dialog">
          <IconDots size={22} stroke={1.75} aria-hidden />
          {t('nav.more')}
        </UnstyledButton>
      </nav>

      {/* Bottom sheet instead of a modal on phones (plan §12.6). */}
      <Drawer opened={moreOpen} onClose={more.close} position="bottom" title={t('nav.more')}>
        <Stack gap={2}>
          {rest.map(({ key, to, icon: Icon }) => (
            <RouterNavLink
              key={key}
              to={to}
              label={t(`nav.${key}`)}
              leftSection={<Icon size={20} stroke={1.75} aria-hidden />}
              onClick={more.close}
            />
          ))}
        </Stack>
      </Drawer>
    </AppShell.Footer>
  );
}
