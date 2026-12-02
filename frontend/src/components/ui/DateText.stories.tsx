import type { Meta, StoryObj } from '@storybook/react-vite';

import { DateText } from './DateText';

const meta: Meta<typeof DateText> = {
  title: 'UI/DateText',
  component: DateText,
  // 10:42 on 1 Dec 2026 in Nepal = 2083 Mangsir 15.
  args: { value: '2026-12-01T04:57:00Z' },
};
export default meta;
type Story = StoryObj<typeof DateText>;

/** BS by default; hover for AD. Switch BS / AD / Both in the app's display settings (ADR 0008). */
export const Default: Story = {};
/** 00:05 in Nepal is already the next day, whatever the device clock says. */
export const JustAfterNepalMidnight: Story = { args: { value: '2026-12-01T18:20:00Z' } };
