// Mantine components that navigate with TanStack Router: typed `to`, preloading on hover, and
// `data-status="active"` + `aria-current="page"` on the current route.
//
// Each wrapper renders Mantine's component *as an <a>* (component="a"). Passing the component to
// createLink on its own only changes the types: Mantine would still render a <button>, which breaks
// middle-click, "open in new tab" and screen-reader link lists.

import {
  ActionIcon,
  Anchor,
  Button,
  type AnchorProps as MantineAnchorProps,
  NavLink,
  type ActionIconProps,
  type ButtonProps,
  type NavLinkProps,
} from '@mantine/core';
import { createLink } from '@tanstack/react-router';
import type { ComponentPropsWithRef } from 'react';

type AnchorProps<P> = Omit<P, 'component'> &
  Omit<ComponentPropsWithRef<'a'>, keyof P | 'onChange' | 'color'>;

function NavLinkAnchor(props: AnchorProps<NavLinkProps>) {
  return <NavLink component="a" {...props} />;
}

function ButtonAnchor(props: AnchorProps<ButtonProps>) {
  return <Button component="a" {...props} />;
}

function AnchorAnchor(props: AnchorProps<MantineAnchorProps>) {
  return <Anchor component="a" {...props} />;
}

function ActionIconAnchor(props: AnchorProps<ActionIconProps>) {
  return <ActionIcon component="a" {...props} />;
}

export const RouterNavLink = createLink(NavLinkAnchor);
export const RouterButton = createLink(ButtonAnchor);
export const RouterActionIcon = createLink(ActionIconAnchor);
export const RouterAnchor = createLink(AnchorAnchor);
