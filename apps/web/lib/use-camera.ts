import { useCallback, useEffect, useRef, useState } from 'react';

export type CameraState = 'off' | 'starting' | 'on' | 'denied' | 'missing' | 'insecure';
type Detector = { detect: (source: CanvasImageSource) => Promise<{ rawValue: string }[]> };
type DetectorClass = { new (options: { formats: string[] }): Detector; getSupportedFormats: () => Promise<string[]> };

const EVERY_MS = 150;
/** jsQR üçün kadr kiçildilir: köhnə telefon da saniyədə bir neçə dəfə oxuya bilsin. */
const FRAME = 640;

/** Telefonun öz QR oxuyucusu varsa o, yoxdursa jsQR işləyir. */
async function createReader(): Promise<(video: HTMLVideoElement) => Promise<string | null>> {
  const Native = (globalThis as { BarcodeDetector?: DetectorClass }).BarcodeDetector;
  if (Native && (await Native.getSupportedFormats().catch((): string[] => [])).some((format) => format === 'qr_code')) {
    const detector = new Native({ formats: ['qr_code'] });
    return async (video) => (await detector.detect(video))[0]?.rawValue ?? null;
  }
  const { default: jsQR } = await import('jsqr');
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  return async (video) => {
    const scale = Math.min(1, FRAME / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    const { data, width, height } = context.getImageData(0, 0, canvas.width, canvas.height);
    return jsQR(data, width, height, { inversionAttempts: 'dontInvert' })?.data || null;
  };
}

export function useCamera(onCode: (code: string) => void) {
  const video = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<CameraState>('off');
  const handler = useRef(onCode);
  useEffect(() => { handler.current = onCode; });
  const wanted = state === 'starting' || state === 'on';

  useEffect(() => {
    if (!wanted) return;
    let stopped = false;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const run = async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'environment', width: { ideal: 1280 } } });
        const element = video.current;
        if (stopped || !element) return stream.getTracks().forEach((track) => track.stop());
        element.srcObject = stream;
        await element.play();
        const read = await createReader();
        if (stopped) return;
        setState('on');
        const tick = async () => {
          if (stopped) return;
          const code = element.videoWidth ? await read(element).catch(() => null) : null;
          if (code && !stopped) handler.current(code);
          timer = setTimeout(() => void tick(), EVERY_MS);
        };
        void tick();
      } catch (error) {
        if (!stopped) setState(error instanceof DOMException && error.name === 'NotAllowedError' ? 'denied' : 'missing');
      }
    };
    void run();
    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [wanted]);

  const start = useCallback(() => setState(!window.isSecureContext ? 'insecure' : 'starting'), []);
  const stop = useCallback(() => setState('off'), []);
  return { video, state, start, stop };
}
