import qrcode from "qrcode-generator";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "./Button";
import { parseAccountQr } from "@/lib/accountNumber";

/**
 * A QR code drawn on this device as SVG (no image service, no inline styles). One path of dark
 * squares inside a quiet zone, so any scanner reads it.
 */
export function QrCode({ text, label, className = "" }: { text: string; label: string; className?: string }) {
  const { size, path } = useMemo(() => {
    const qr = qrcode(0, "M");
    qr.addData(text);
    qr.make();
    const count = qr.getModuleCount();
    let d = "";
    for (let row = 0; row < count; row++) {
      for (let col = 0; col < count; col++) {
        if (qr.isDark(row, col)) d += `M${col + 4} ${row + 4}h1v1h-1z`;
      }
    }
    return { size: count + 8, path: d };
  }, [text]);
  return (
    <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} className={className} shapeRendering="crispEdges" data-testid="qr">
      <rect width={size} height={size} fill="#FFFFFF" />
      <path d={path} fill="#082F29" />
    </svg>
  );
}

/**
 * Reads a ZubeKobo account QR code with the camera, on this device (jsQR). Only the exact ZK1 format
 * is accepted: no link is ever opened and nothing is paid. The camera starts on request and stops
 * when a code is read, when this closes, or when the page is hidden.
 */
export function QrScanner({ onNumber, onClose }: { onNumber: (number: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [message, setMessage] = useState("Point your camera at a ZubeKobo account QR code.");

  useEffect(() => {
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setInterval> | null = null;
    let stopped = false;
    const stop = () => {
      stopped = true;
      if (timer) clearInterval(timer);
      stream?.getTracks().forEach((t) => t.stop());
      stream = null;
      if (video.current) video.current.srcObject = null;
    };
    const hidden = () => {
      if (document.hidden) {
        stop();
        onClose();
      }
    };
    document.addEventListener("visibilitychange", hidden);
    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setMessage("This browser cannot use a camera here. Type the number instead.");
        return;
      }
      const [{ default: jsQR }, media] = await Promise.all([
        import("jsqr"),
        navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false }).catch(() => null),
      ]);
      if (stopped) return media?.getTracks().forEach((t) => t.stop());
      if (!media) {
        setMessage("The camera is not available or permission was not given. Type the number instead.");
        return;
      }
      stream = media;
      const v = video.current;
      const c = canvas.current;
      if (!v || !c) return stop();
      v.srcObject = media;
      await v.play().catch(() => undefined);
      const context = c.getContext("2d", { willReadFrequently: true });
      timer = setInterval(() => {
        if (!context || v.readyState < 2 || !v.videoWidth) return;
        c.width = v.videoWidth;
        c.height = v.videoHeight;
        context.drawImage(v, 0, 0, c.width, c.height);
        const code = jsQR(context.getImageData(0, 0, c.width, c.height).data, c.width, c.height, { inversionAttempts: "dontInvert" });
        if (!code) return;
        const number = parseAccountQr(code.data);
        if (number) {
          stop();
          onNumber(number);
        } else {
          setMessage("That QR code isn’t a ZubeKobo account. Nothing was opened.");
        }
      }, 200);
    })();
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      stop();
    };
  }, [onNumber, onClose]);

  return (
    <div className="mt-3 rounded-2xl border border-line bg-soft p-4" data-testid="scanner">
      <div className="w-full max-w-[360px] overflow-hidden rounded-xl bg-emerald">
        <video ref={video} muted playsInline className="block aspect-square w-full object-cover" data-testid="scanner-video" />
        <canvas ref={canvas} hidden />
      </div>
      <p role="status" className="m-0 mt-3 text-[15px]" data-testid="scanner-message">
        {message}
      </p>
      <Button size="sm" variant="outline" className="mt-3" onClick={onClose}>
        Stop scanning
      </Button>
    </div>
  );
}
