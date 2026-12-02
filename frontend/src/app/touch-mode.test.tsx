import { ActionIcon, Button } from '@mantine/core';
import { act, render, screen } from '@testing-library/react';

import { usePreferences, type TouchModeSetting } from '@/lib/preferences';

import { Providers } from './providers';

/** Pretend the device has a touch screen (pointer: coarse) or a mouse. */
function mockPointer(coarse: boolean) {
  const original = window.matchMedia.bind(window);
  window.matchMedia = (query: string) => {
    const list = original(query);
    Object.defineProperty(list, 'matches', { value: coarse && query === '(pointer: coarse)' });
    return list;
  };
  return () => {
    window.matchMedia = original;
  };
}

function renderControls(setting: TouchModeSetting, coarse: boolean) {
  const restore = mockPointer(coarse);
  act(() => {
    usePreferences.getState().setTouchMode(setting);
  });
  render(
    <Providers env="test">
      <Button>Pay</Button>
      <ActionIcon aria-label="Menu">≡</ActionIcon>
    </Providers>,
  );
  restore();
  return {
    button: screen.getByRole('button', { name: 'Pay' }),
    icon: screen.getByRole('button', { name: 'Menu' }),
  };
}

describe('touch mode', () => {
  afterEach(() => {
    act(() => {
      usePreferences.getState().setTouchMode('auto');
    });
  });

  it('auto + touch screen → large controls, 48 px icon buttons', () => {
    const { button, icon } = renderControls('auto', true);
    expect(button).toHaveAttribute('data-size', 'lg');
    expect(icon.style.getPropertyValue('--ai-size')).toBe('calc(3rem * var(--mantine-scale))');
  });

  it('auto + mouse → normal controls', () => {
    const { button } = renderControls('auto', false);
    expect(button).not.toHaveAttribute('data-size', 'lg');
  });

  it('can be forced on with a mouse', () => {
    expect(renderControls('on', false).button).toHaveAttribute('data-size', 'lg');
  });

  it('can be forced off on a touch screen', () => {
    expect(renderControls('off', true).button).not.toHaveAttribute('data-size', 'lg');
  });
});
