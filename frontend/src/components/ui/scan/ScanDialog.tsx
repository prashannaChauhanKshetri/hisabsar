import { Button, Modal, Stack, Text } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { hs } from '@/app/tokens';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { beep } from '@/lib/beep';

import { createScanGate, frameArea } from './scan';
import classes from './scan.module.css';

/** Pause between two reads: quick enough to feel instant, light enough for a cheap phone. */
const READ_EVERY_MS = 120;

type Problem = 'denied' | 'noCamera' | 'failed';

/** What happened to a scanned barcode, said under the picture. */
export interface ScanResult {
  ok: boolean;
  message: string;
}

interface ScanDialogProps {
  opened: boolean;
  onClose: () => void;
  /** Same lookup as a typed barcode. */
  onScan: (code: string) => ScanResult;
}

/**
 * The phone's camera as the barcode scanner (owner's answer A14). Stays open, so a pile of clothes is
 * scanned one tag after another; Done goes back to the cart.
 */
export function ScanDialog({ opened, onClose, onScan }: ScanDialogProps) {
  const { t } = useTranslation();
  const phone = useMediaQuery('(max-width: 36em)');
  return (
    <Modal
      opened={opened}
      onClose={onClose}
      fullScreen={phone}
      title={t('sell.scanTitle')}
      closeButtonProps={{ 'aria-label': t('app.close') }}
    >
      <Scanner onScan={onScan} onClose={onClose} />
    </Modal>
  );
}

/** Mounted only while the dialog is open: the camera is on exactly that long. */
function Scanner({ onScan, onClose }: Omit<ScanDialogProps, 'opened'>) {
  const { t } = useTranslation();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [result, setResult] = useState<ScanResult | null>(null);

  const scanned = useEffectEvent((code: string) => {
    const result = onScan(code);
    beep(result.ok);
    setResult(result);
  });

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const stopped = new AbortController();
    runScanner(video, stopped.signal, (code) => {
      scanned(code);
    }).catch((error: unknown) => {
      if (!stopped.signal.aborted) setProblem(problemOf(error));
    });
    return () => {
      stopped.abort();
    };
  }, []);

  return (
    <Stack>
      {problem ? (
        <ErrorAlert>{t(`sell.scanProblem_${problem}`)}</ErrorAlert>
      ) : (
        <>
          <div className={classes.scanView}>
            <video ref={videoRef} muted playsInline aria-label={t('sell.scanPicture')} />
            <div className={classes.scanFrame} />
          </div>
          <Text
            role="status"
            ta="center"
            fw={result ? 600 : 400}
            c={!result ? hs('text2') : result.ok ? hs('successText') : hs('warningText')}
          >
            {result?.message ?? t('sell.scanHelp')}
          </Text>
        </>
      )}
      <Button size="lg" fullWidth onClick={onClose}>
        {t('sell.scanDone')}
      </Button>
    </Stack>
  );
}

class NoCamera extends Error {}

function problemOf(error: unknown): Problem {
  if (error instanceof NoCamera) return 'noCamera';
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError') return 'denied';
  return name === 'NotFoundError' ? 'noCamera' : 'failed';
}

/** Turns the camera on and reports each tag, until `stopped`. */
async function runScanner(
  video: HTMLVideoElement,
  stopped: AbortSignal,
  onCode: (code: string) => void,
) {
  // Browsers offer the camera only on https (and localhost).
  if (!('mediaDevices' in navigator)) throw new NoCamera();
  const isStopped = () => stopped.aborted;
  // The decoder first: if it cannot load, the camera never comes on.
  const reader = await import('@/lib/barcode-reader');
  await reader.prepareReader();
  if (isStopped()) return;
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: 'environment', width: { ideal: 1280 } },
  });
  const off = () => {
    for (const track of stream.getTracks()) track.stop();
  };
  if (isStopped()) {
    off();
    return;
  }
  stopped.addEventListener('abort', off);

  video.srcObject = stream;
  await video.play();

  const canvas = document.createElement('canvas');
  const pen = canvas.getContext('2d', { willReadFrequently: true });
  const passes = createScanGate();
  while (!isStopped() && pen) {
    if (video.videoWidth > 0) {
      const { x, y, width, height } = frameArea(
        { width: video.videoWidth, height: video.videoHeight },
        { width: video.clientWidth, height: video.clientHeight },
      );
      canvas.width = width;
      canvas.height = height;
      pen.drawImage(video, x, y, width, height, 0, 0, width, height);
      const code = await reader.readCode128(pen.getImageData(0, 0, width, height));
      // Re-read: the dialog may have closed while the picture was being decoded.
      if (code && !isStopped() && passes(code, performance.now())) onCode(code);
    }
    await new Promise((resolve) => setTimeout(resolve, READ_EVERY_MS));
  }
}
