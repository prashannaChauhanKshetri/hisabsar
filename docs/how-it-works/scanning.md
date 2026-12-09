# Scanning barcodes

Hisabsar reads a price tag in two ways: a **scanner** (USB or Bluetooth) or a **camera** (a phone's,
a tablet's or a laptop's webcam). Both end in the same lookup: barcode → the exact item (design, size
and colour).

## The barcode on a tag

- Every size and colour of a design has its own **8-digit number**, e.g. `20000031` = Block print
  cotton kurtha, White, M. The server hands them out from one counter per shop
  (`BarcodeSequence`, locked while numbers are taken), so two items never share one.
- Labels prints it as **Code 128**, a barcode almost every scanner reads.
- Because the number names one exact item, one scan also tells the size and colour.

## A scanner is a keyboard

A USB or Bluetooth scanner pretends to be a keyboard: it reads the tag, "types" the digits in a few
milliseconds and presses **Enter**.

1. The cursor is in the search box (Sell) or the scan box (Count stock). **F2** jumps there.
2. The scanner types `20000031` and Enter.
3. Sell adds the item to the bill; Count stock counts one more. The box clears for the next tag.
4. An unknown number says "No item has the barcode …".

Nothing to install. The one setting that matters: the scanner must send **Enter after each code**
(most do; otherwise turn on the "Enter / CR suffix" from its manual).

**Scanner or person?** A scanner types each key in under 10 ms; a person takes 100 ms or more. Settings
→ Device → *Scan test* shows "Scanner" or "Typed" for each code (`features/hardware/scanner.ts`, under
35 ms a key over at least 4 keys = scanner).

## The camera

1. **Scan** (on Sell and Count stock, on every device) opens the camera. Browsers allow the camera
   only on HTTPS or `localhost`, which is why `make phone` serves `https://`.
2. Hold the barcode inside the frame.
3. About 8 times a second a still is taken, cropped to the frame, and read by the **zxing** decoder
   (WebAssembly, ADR 0013). It runs on the device: no picture leaves it, and it works with no internet.
4. A tag counts **once while it stays in view**; take it away for a second (or show another) and it
   counts again. Otherwise one tag held still would add eight pieces a second (`scan.ts`,
   `createScanGate`).
5. The dialog stays open for a pile of clothes, one tag after another. **Done** closes it.

The decoder is about 1 MB, so it is loaded only when needed: Sell loads it in the background as soon as
it opens, so the camera still works if the internet drops later.

## Offline

- **Sell** looks the barcode up in the counter's copy of the catalogue (IndexedDB): scanning and
  billing need no internet.
- **Count stock** loads the shop's items once when it opens, so each scan is answered on the device;
  posting the count needs the internet.

## Ideas to take away

- **Use the simplest interface the hardware already speaks.** A scanner as a keyboard needs no
  driver, no app and no special code: the same box serves typing and scanning.
- **Debounce physical inputs.** A camera sees the same tag many times a second; a "once while in view"
  gate turns a stream of readings into one event per tag.
- **Load heavy code lazily, but early.** The decoder is not in the first download, yet it is fetched
  before it is needed, while the network is still up.

## Try it

- Laptop: open Sell or Count stock, type a barcode from the Stock page (e.g. `20000031`) and press
  Enter, which is what a scanner does. Or press **Scan** and hold a printed tag up to the webcam.
- Phone: `make phone`, open the address it prints, press **Scan**.
- A real scanner: Settings → Device → Scan test.
