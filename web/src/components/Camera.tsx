import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { Button } from "./Button";
import { Icon } from "./Icon";

export type CameraHandle = { captured: boolean; erase: () => void };

/**
 * The optional on-device selfie step. The camera starts only when the customer presses Start, stops
 * as soon as a picture is taken, when the page is hidden or left, and when this step closes. The
 * picture stays in a canvas on this page and is never read, sent or stored; erase() clears it.
 */
export function Camera({ handle, onUnavailable }: { handle: Ref<CameraHandle>; onUnavailable: (message: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const [mode, setMode] = useState<"idle" | "live" | "captured">("idle");

  const stop = useCallback(() => {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    if (video.current) video.current.srcObject = null;
  }, []);

  const erase = useCallback(() => {
    stop();
    const c = canvas.current;
    if (c) {
      c.getContext("2d")?.clearRect(0, 0, c.width, c.height);
      c.width = 0;
      c.height = 0;
    }
    setMode("idle");
  }, [stop]);

  useImperativeHandle(handle, () => ({ captured: mode === "captured", erase }), [mode, erase]);

  useEffect(() => {
    const hidden = () => {
      if (document.hidden) erase();
    };
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", erase);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("pagehide", erase);
      erase();
    };
  }, [erase]);

  async function start() {
    erase();
    if (!navigator.mediaDevices?.getUserMedia) {
      onUnavailable("Your browser cannot use a camera here. A sample selfie is selected instead.");
      return;
    }
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: false });
    } catch {
      onUnavailable("The camera is not available or permission was not given. A sample selfie is selected instead.");
      return;
    }
    if (video.current) {
      video.current.srcObject = stream.current;
      await video.current.play().catch(() => undefined);
    }
    setMode("live");
  }

  function capture() {
    const v = video.current;
    const c = canvas.current;
    if (!v || !c) return;
    c.width = v.videoWidth || 320;
    c.height = v.videoHeight || 240;
    c.getContext("2d")?.drawImage(v, 0, 0, c.width, c.height);
    stop(); // the camera turns off as soon as the picture is taken
    setMode("captured");
  }

  return (
    <div className="mt-3 rounded-2xl border border-line bg-soft p-4" data-testid="camera">
      <p className="m-0 text-[15px] text-ink">
        Your camera stays on this device. We don’t need a real ID, there is no face matching, and the picture is erased when you
        submit.
      </p>
      <div className="mt-3 w-full max-w-[360px] overflow-hidden rounded-xl bg-emerald/90">
        <video ref={video} hidden={mode !== "live"} muted playsInline className="block aspect-[4/3] w-full object-cover" data-testid="camera-video" />
        <canvas ref={canvas} hidden={mode !== "captured"} className="block w-full" data-testid="camera-picture" />
        {mode === "idle" ? (
          <div className="grid aspect-[4/3] place-items-center text-mist">
            <Icon name="user" className="size-14" />
          </div>
        ) : null}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {mode === "idle" ? (
          <Button size="sm" onClick={start}>
            Start camera
          </Button>
        ) : null}
        {mode === "live" ? (
          <Button size="sm" onClick={capture}>
            Take picture
          </Button>
        ) : null}
        {mode === "captured" ? (
          <Button size="sm" variant="outline" onClick={start}>
            Retake
          </Button>
        ) : null}
        {mode !== "idle" ? (
          <Button size="sm" variant="ghost" onClick={erase}>
            Discard picture
          </Button>
        ) : null}
      </div>
    </div>
  );
}
