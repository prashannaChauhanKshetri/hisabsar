import { Box, Card, SimpleGrid, Stack, Text, Title } from '@mantine/core';
import type { Icon } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { hs } from '@/app/tokens';
import { PageHeader } from '@/components/ui/PageHeader';
import { RouterNavLink } from '@/components/ui/RouterLinks';

import type { SettingsSectionKey } from './sections';
import classes from './settings.module.css';

export interface SettingsSection {
  key: SettingsSectionKey;
  label: string;
  description: string;
  icon: Icon;
  content: ReactNode;
}

interface SettingsLayoutProps {
  sections: SettingsSection[];
  current: SettingsSectionKey;
}

/**
 * Reference layout (docs/design/ref-settings.png): a sage menu panel on the left, the chosen
 * section on the right. On phones the menu sits above the section. The section is in the URL
 * (?section=), so Back and shared links work (plan §12.5 rule 7).
 */
export function SettingsLayout({ sections, current }: SettingsLayoutProps) {
  const { t } = useTranslation();
  const active = sections.find((s) => s.key === current) ?? sections[0];
  if (!active) return null;

  return (
    <>
      <PageHeader title={t('settings.title')} breadcrumb={[t('settings.title'), active.label]} />
      <SimpleGrid cols={{ base: 1, md: 2 }} spacing="lg" className={classes.grid}>
        <Card component="nav" aria-label={t('settings.title')} padding="sm">
          <Stack gap={2}>
            {sections.map(({ key, label, icon: SectionIcon }) => (
              <RouterNavLink
                key={key}
                to="/settings"
                search={{ section: key }}
                // Active by the section in the URL, not just the path (all sections share /settings).
                active={key === active.key}
                aria-current={key === active.key ? 'page' : undefined}
                label={label}
                leftSection={<SectionIcon size={22} stroke={1.75} aria-hidden />}
                className={classes.navLink}
              />
            ))}
          </Stack>
        </Card>

        <Box>
          <Stack gap={4} mb="md">
            <Title order={3}>{active.label}</Title>
            <Text c={hs('text2')}>{active.description}</Text>
          </Stack>
          {active.content}
        </Box>
      </SimpleGrid>
    </>
  );
}
