import { IconShirt } from '@tabler/icons-react';
import { useState } from 'react';

/**
 * A product photo, or the shirt icon when there is none or it cannot load (offline, photos are not
 * on the device yet). Decorative: the name next to it says what it is.
 */
export function Thumb({
  src,
  className,
  iconSize,
}: {
  src: string | null;
  className: string | undefined;
  iconSize: number;
}) {
  const [failed, setFailed] = useState(false);
  return (
    <div className={className} aria-hidden>
      {src && !failed ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          onError={() => {
            setFailed(true);
          }}
        />
      ) : (
        <IconShirt size={iconSize} stroke={1.75} />
      )}
    </div>
  );
}
