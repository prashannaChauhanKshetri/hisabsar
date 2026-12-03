import { Button, SimpleGrid } from '@mantine/core';
import { IconBackspace } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';

/** Large enough for any bill at a shop counter; keeps the number a safe integer. */
const MAX_DIGITS = 9;

interface KeypadProps {
  value: number | null;
  onChange: (npr: number | null) => void;
}

/** On-screen number pad for cash on phones and in touch mode (plan §12.8): whole rupees only. */
export function Keypad({ value, onChange }: KeypadProps) {
  const { t } = useTranslation();
  const digits = value === null ? '' : String(value);
  const type = (more: string) => {
    const next = (digits + more).replace(/^0+/, '');
    if (next.length > MAX_DIGITS) return;
    onChange(next ? Number(next) : null);
  };

  return (
    <SimpleGrid cols={3} spacing="xs" role="group" aria-label={t('checkout.keypad')}>
      {['1', '2', '3', '4', '5', '6', '7', '8', '9', '00', '0'].map((key) => (
        <Button
          key={key}
          type="button"
          variant="default"
          size="xl"
          className="hs-num"
          onClick={() => {
            type(key);
          }}
        >
          {key}
        </Button>
      ))}
      <Button
        type="button"
        variant="default"
        size="xl"
        aria-label={t('checkout.backspace')}
        onClick={() => {
          const next = digits.slice(0, -1);
          onChange(next ? Number(next) : null);
        }}
      >
        <IconBackspace size={24} stroke={1.75} />
      </Button>
    </SimpleGrid>
  );
}
