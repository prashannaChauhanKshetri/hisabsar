import { Button } from '@mantine/core';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { IconReceipt, IconShirt } from '@tabler/icons-react';

import { EmptyState } from './EmptyState';

const meta: Meta<typeof EmptyState> = {
  title: 'UI/EmptyState',
  component: EmptyState,
};
export default meta;
type Story = StoryObj<typeof EmptyState>;

export const NoBillsToday: Story = {
  args: {
    icon: IconReceipt,
    title: 'No bills today',
    description: 'Bills made at the counter appear here as soon as they are saved.',
  },
};

/** With its one action (plan §12.7: "short text + one action"). */
export const WithAction: Story = {
  args: {
    icon: IconShirt,
    title: 'No products yet',
    description: 'Add your first product with its sizes and colours to start billing.',
    action: <Button>Add product</Button>,
  },
};
