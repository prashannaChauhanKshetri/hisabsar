import { Avatar, type MantineSize } from '@mantine/core';

import { shopInitials } from '@/lib/initials';

interface ShopAvatarProps {
  /** Shop name, shown next to the avatar; the avatar itself is decorative. */
  name: string;
  /** The shop's own logo. Until the owner uploads one (Settings → Shop), initials are shown. */
  src?: string | null;
  size?: MantineSize | number;
}

/** The shop's mark: its uploaded logo, or a teal tile with its initials as a placeholder. */
export function ShopAvatar({ name, src = null, size = 32 }: ShopAvatarProps) {
  return (
    <Avatar src={src} size={size} radius="md" color="teal" variant="filled" alt="" aria-hidden>
      {shopInitials(name)}
    </Avatar>
  );
}
