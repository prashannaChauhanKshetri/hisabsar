// The rules of camera scanning, apart from the camera: which part of the picture counts, and when a
// tag counts again.

/** A tag must be out of view this long before it counts again. */
export const OUT_OF_VIEW_MS = 1000;

/**
 * Lets each tag through once while it stays in view: the camera reads the same tag many times a
 * second. Kept per barcode, so two tags side by side don't keep re-adding each other.
 */
export function createScanGate() {
  const lastSeen = new Map<string, number>();
  return (code: string, now: number): boolean => {
    const before = lastSeen.get(code);
    lastSeen.set(code, now);
    return before === undefined || now - before >= OUT_OF_VIEW_MS;
  };
}

/** The frame drawn over the picture, as a share of it (see .scanFrame). */
export const FRAME = { width: 0.9, height: 0.5 };

interface Size {
  width: number;
  height: number;
}

/**
 * The part of the camera's picture inside the frame on screen. The picture fills its box and is
 * cropped (object-fit: cover), so what is off screen must not be read either.
 */
export function frameArea(picture: Size, box: Size) {
  const scale = Math.max(box.width / picture.width, box.height / picture.height);
  const width = Math.round((box.width / scale) * FRAME.width);
  const height = Math.round((box.height / scale) * FRAME.height);
  return {
    x: Math.round((picture.width - width) / 2),
    y: Math.round((picture.height - height) / 2),
    width,
    height,
  };
}
