import { Breadcrumbs, Group, Stack, Text, Title } from '@mantine/core';
import type { ReactNode } from 'react';

import { hs } from '@/app/tokens';

interface PageHeaderProps {
  title: string;
  /** Where this page sits, e.g. ['Settings', 'Display']. The last item is the current page. */
  breadcrumb?: string[];
  /** Optional back control (a router link) shown before the breadcrumb, as in the reference. */
  back?: ReactNode;
  /** Page-level actions on the right, e.g. the primary button. */
  actions?: ReactNode;
}

/** The same header on every page (plan §12.5 rule 1: consistency): back, breadcrumb, title, actions. */
export function PageHeader({ title, breadcrumb, back, actions }: PageHeaderProps) {
  return (
    <Stack gap="xs" mb="lg">
      {(back ?? breadcrumb) && (
        <Group gap="sm" wrap="nowrap">
          {back}
          {breadcrumb && (
            <Breadcrumbs separator="›" separatorMargin={6}>
              {breadcrumb.map((item, i) => (
                <Text
                  key={item}
                  size="sm"
                  fw={i === breadcrumb.length - 1 ? 600 : 400}
                  c={i === breadcrumb.length - 1 ? hs('text') : hs('text2')}
                  aria-current={i === breadcrumb.length - 1 ? 'page' : undefined}
                >
                  {item}
                </Text>
              ))}
            </Breadcrumbs>
          )}
        </Group>
      )}
      <Group justify="space-between" wrap="nowrap" align="center">
        <Title order={2}>{title}</Title>
        {actions}
      </Group>
    </Stack>
  );
}
