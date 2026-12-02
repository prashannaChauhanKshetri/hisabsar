import type { Meta, StoryObj } from '@storybook/react-vite';

import { ErrorAlert } from './ErrorAlert';

const meta: Meta<typeof ErrorAlert> = {
  title: 'UI/ErrorAlert',
  component: ErrorAlert,
};
export default meta;
type Story = StoryObj<typeof ErrorAlert>;

export const WrongPassword: Story = { args: { children: 'Email or password is wrong.' } };
export const NetworkDown: Story = {
  args: { children: 'Cannot reach Hisabsar. Check the internet connection and try again.' },
};
