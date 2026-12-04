// Reads the Code 128 tags we print from a camera picture (ADR 0013). Import this file lazily: the
// decoder is about 1 MB. It is served with the app; the library's default is a public CDN, which
// would not work offline.

import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url';

/** Downloads and starts the decoder; calling it again is free. */
export async function prepareReader(): Promise<void> {
  await prepareZXingModule({
    overrides: { locateFile: () => wasmUrl },
    equalityFn: () => true, // always the same file: keep the one already started
    fireImmediately: true,
  });
}

/** The text of the barcode in the picture, or null when there is none. */
export async function readCode128(picture: ImageData): Promise<string | null> {
  const [found] = await readBarcodes(picture, { formats: ['Code128'], maxNumberOfSymbols: 1 });
  return found?.text ?? null;
}
