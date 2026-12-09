# 0013 — Use zxing-wasm to read barcodes with the camera

- **Status:** accepted
- **Date:** 2026-12-04

## Context
Femina has no hardware scanner yet, so the phone's camera reads the Code 128 tags we print (owner's
answer A14). It must work with no network. The browser's own `BarcodeDetector` is missing on iPhones
and in Firefox, and writing a decoder that copes with blur and bad light is not our business.

## Decision
`zxing-wasm` 3.1.8 (MIT), the reader build only, used in `src/lib/barcode-reader.ts`. The decoder file
(about 950 KB) is served with the app: the library's default is a public CDN, which fails offline. It
loads in its own chunk, only on touch devices that open Sell, before the cashier needs it.

## Consequences
- Same behaviour on Android and iPhone; nothing about the picture leaves the device.
- Browsers give the camera to a page only over HTTPS (or on localhost).
- A Content-Security-Policy added later must allow `'wasm-unsafe-eval'`, and a Permissions-Policy must
  allow the camera for our own origin.
- To undo: remove the Scan button, `ScanDialog`, `scan.ts` and `barcode-reader.ts`. Typed barcodes and
  USB or Bluetooth scanners do not use this.

## Update 2026-12-08

The Scan button now shows on every device, not only touch screens: a laptop's webcam reads tags too
(owner's request). Sell loads the decoder on every device, so a laptop can scan with the camera after
the internet drops. USB scanners still type into the search box.
