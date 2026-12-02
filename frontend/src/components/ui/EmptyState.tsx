import { Stack, Text, ThemeIcon, Title } from '@mantine/core';
import type { Icon } from '@tabler/icons-react';
import type { ReactNode } from 'react';

import { hs } from '@/app/tokens';

interface EmptyStateProps {
  icon: Icon;
  title: string;
  /** One or two short sentences. */
  description: string;
  /** At most one action (plan §12.7: "short text + one action"). */
  action?: ReactNode;
}

/** The shared empty / not-yet-available state for lists and screens. */
export function EmptyState({ icon: IconComponent, title, description, action }: EmptyStateProps) {
  return (
    // 36rem ≈ 70 characters, the plan's maximum line length (§12.3).
    <Stack align="center" gap="sm" py="xl" px="md" ta="center" maw="36rem" mx="auto">
      <ThemeIcon size="xl" radius="xl" variant="light" color="slate" aria-hidden>
        <IconComponent stroke={1.75} />
      </ThemeIcon>
      <Title order={4}>{title}</Title>
      <Text c={hs('text2')}>{description}</Text>
      {action}
    </Stack>
  );
}
