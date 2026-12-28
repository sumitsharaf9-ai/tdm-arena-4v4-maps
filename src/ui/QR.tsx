import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import jsQR from 'jsqr';

export function QRShow({ text, size = 280 }: { text: string; size?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [big, setBig] = useState(false);
  useEffect(() => {
    if (!ref.current || !text) return;
    QRCode.toCanvas(ref.current, text, { errorCorrectionLevel: 'L', margin: 2, width: big ? Math.min(window.innerHeight, window.innerWidth) - 16 : size, color: { dark: '#000000', light: '#ffffff' } }).catch(() => {});
  }, [text, size, big]);
  return (
    <>
      <canvas ref={ref} onClick={() => setBig(true)} className="rounded-lg bg-white" style={{ imageRendering: 'pixelated', display: big ? 'none' : 'block', width: size, height: size }} />
      {big && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-white" onClick={() => setBig(false)}>
          <canvas ref={ref} style={{ imageRendering: 'pixelated' }} />
          <div className="absolute bottom-2 left-1/2 -translate-x-1/2 rounded bg-black/70 px-3 py-1 text-xs text-white">Tap to close • point the other phone's camera here</div>
        </div>
      )}
      {!big && <div className="mt-1 text-center text-[10px] text-slate-400">Tap the QR to enlarge</div>}
    </>
  );
}

export function QRScan({ onCode, onClose }: { onCode: (code: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    let stop = false;
    let stream: MediaStream | null = null;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    let timer = 0;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } });
        const v = video.current!;
        v.srcObject = stream;
        await v.play();
        const tick = () => {
          if (stop) return;
          if (v.videoWidth > 0) {
            const w = Math.min(960, v.videoWidth);
            const h = Math.round((w * v.videoHeight) / v.videoWidth);
            canvas.width = w;
            canvas.height = h;
            ctx.drawImage(v, 0, 0, w, h);
            const img = ctx.getImageData(0, 0, w, h);
            const res = jsQR(img.data, w, h, { inversionAttempts: 'dontInvert' });
            if (res && res.data) {
              stop = true;
              onCode(res.data);
              return;
            }
          }
          timer = window.setTimeout(tick, 140);
        };
        tick();
      } catch (e) {
        setErr('Camera unavailable. Allow camera permission, or paste the code instead.');
        console.warn(e);
      }
    })();
    return () => {
      stop = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="fixed inset-0 z-[80] flex flex-col items-center justify-center bg-black/95 p-3">
      <video ref={video} playsInline muted className="max-h-[75vh] max-w-full rounded-xl border-2 border-cyan-400" />
      <div className="mt-3 text-center text-sm text-slate-200">{err || 'Point the camera at the other phone\u2019s QR code'}</div>
      <button onClick={onClose} className="mt-3 rounded-xl bg-white/15 px-6 py-2 text-sm font-black uppercase tracking-widest text-white">
        Cancel
      </button>
    </div>
  );
}
