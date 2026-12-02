import type { Meta, StoryObj } from '@storybook/react-vite';

import { MoneyText } from './MoneyText';

const meta: Meta<typeof MoneyText> = {
  title: 'UI/MoneyText',
  component: MoneyText,
  args: { value: 125000 },
};
export default meta;
type Story = StoryObj<typeof MoneyText>;

/** Lakh grouping, whole rupees (ADR 0009). Toggle Nepali digits in the app's display settings. */
export const Default: Story = {};
export const SmallBill: Story = { args: { value: 950 } };
export const Crore: Story = { args: { value: 12500000 } };
/** Returns and refunds are negative. */
export const Refund: Story = { args: { value: -500 } };
/** Hero size, as the cart total will use it. */
export const Large: Story = { args: { value: 3300, size: 'xl', fw: 700 } };
