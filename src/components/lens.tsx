import { useEffect, useRef, useState } from "react";
import { Aperture, ImagePlus, Minus, Plus, X } from "lucide-react";
import { brandById, formatAud, formatShare, keptAmount, type Brand } from "@/lib/brands";
import { scanFrame } from "@/lib/scan.functions";

type Lock = {
  brand: Brand;
  item: string;
  price: number;
  priceSeen: boolean;
  x: number;
  y: number;
};

type Pin = { x: number; y: number; above: boolean };

export function Lens() {
  const stageRef = useRef<HTMLElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [live, setLive] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [lock, setLock] = useState<Lock | null>(null);
  const [pin, setPin] = useState<Pin | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setBlocked(true);
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
        }
        setLive(true);
      } catch {
        setBlocked(true);
      }
    }
    void start();
    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  useEffect(() => {
    if (!lock) return;
    const point = lock;
    function place() {
      setPin(placePin(stageRef.current, videoRef.current, point.x, point.y, live));
    }
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [lock, live]);

  useEffect(() => {
    if (!note) return;
    const timer = window.setTimeout(() => setNote(null), 1600);
    return () => window.clearTimeout(timer);
  }, [note]);

  async function readBlob(blob: Blob) {
    setBusy(true);
    setNote(null);
    setLock(null);
    try {
      const image = await blobToDataUrl(blob);
      const result = await scanFrame({ data: { image } });
      if (!result.ok) {
        setNote(result.error);
        return;
      }
      if (!result.hit.brandId) return;
      const brand = brandById[result.hit.brandId];
      if (!brand) return;
      const seen = result.hit.priceSeen && result.hit.priceAud != null;
      setLock({
        brand,
        item: result.hit.item,
        price: seen ? result.hit.priceAud! : brand.price,
        priceSeen: seen,
        x: result.hit.x,
        y: result.hit.y,
      });
    } catch (err) {
      setNote(err instanceof Error ? err.message : "Could not read that.");
    } finally {
      setBusy(false);
    }
  }

  async function readLive() {
    const video = videoRef.current;
    if (!video || !live || video.videoWidth === 0) {
      fileRef.current?.click();
      return;
    }
    await readBlob(await frameBlob(video));
  }

  function nudge(dir: -1 | 1) {
    setLock((current) => {
      if (!current) return current;
      const step = current.price >= 500 ? 100 : current.price >= 40 ? 5 : 0.5;
      const price = Math.max(0.5, Math.round((current.price + dir * step) * 100) / 100);
      return { ...current, price, priceSeen: false };
    });
  }

  return (
    <main ref={stageRef} className="relative h-dvh overflow-hidden bg-lens text-paper">
      <video
        ref={videoRef}
        className={`absolute inset-0 h-full w-full object-cover ${live ? "opacity-100" : "opacity-0"}`}
        playsInline
        muted
        autoPlay
      />

      {!lock && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <div className={`h-24 w-24 rounded-full border border-paper/50 ${busy ? "animate-pulse" : ""}`} />
        </div>
      )}

      {blocked && !lock && (
        <p className="pointer-events-none absolute inset-x-0 top-1/2 mt-16 text-center text-sm text-paper/80">
          Allow the camera, or add a photo.
        </p>
      )}

      {note && !lock && (
        <p className="pointer-events-none absolute inset-x-6 bottom-28 text-center text-sm text-paper/80">{note}</p>
      )}

      {lock && pin && (
        <div className="absolute z-20 w-56" style={{ left: pin.x, top: pin.y, transform: pin.above ? "translate(-50%, calc(-100% - 14px))" : "translate(-50%, 14px)" }}>
          {pin.above ? null : <Stem flip />}
          <article className="rounded-2xl bg-paper p-3 text-ink shadow-lg">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="font-display text-2xl leading-none">{lock.brand.name}</h2>
                <p className="mt-1 text-xs text-muted">{lock.item}</p>
              </div>
              <button type="button" onClick={() => setLock(null)} aria-label="Dismiss" className="rounded-full p-1 text-muted">
                <X className="size-4" />
              </button>
            </div>
            <p className="mt-3 font-display text-3xl leading-none">{formatAud(lock.price)}</p>
            <p className="mt-1 text-xs text-muted">{lock.priceSeen ? "On the tag" : "Typical ticket"}</p>
            <div className="mt-2 flex gap-2">
              <button type="button" onClick={() => nudge(-1)} aria-label="Lower price" className="grid size-11 place-items-center rounded-full border border-line">
                <Minus className="size-4" />
              </button>
              <button type="button" onClick={() => nudge(1)} aria-label="Raise price" className="grid size-11 place-items-center rounded-full border border-line">
                <Plus className="size-4" />
              </button>
            </div>
            <p className="mt-3 font-display text-2xl leading-none text-tax">{formatAud(keptAmount(lock.brand, lock.price))}</p>
            <p className="mt-1 text-xs text-tax">stays as company tax · {formatShare(lock.brand)}</p>
          </article>
          {pin.above ? <Stem /> : null}
        </div>
      )}

      <div className="safe-bottom absolute inset-x-0 bottom-0 z-30 flex items-center justify-center gap-4">
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="grid size-12 place-items-center rounded-full bg-glass/80 text-paper"
          aria-label="Add a photo"
        >
          <ImagePlus className="size-5" />
        </button>
        <button
          type="button"
          onClick={() => void readLive()}
          disabled={busy}
          className="grid size-16 place-items-center rounded-full bg-copper text-paper disabled:opacity-60"
          aria-label="Look for a logo"
        >
          <Aperture className="size-7" />
        </button>
        <span className="size-12" aria-hidden />
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void readBlob(file);
        }}
      />
    </main>
  );
}

function Stem({ flip = false }: { flip?: boolean }) {
  const line = <div className="h-3 w-px bg-paper" />;
  const dot = <div className="size-2 rounded-full bg-paper" />;
  return <div className="flex flex-col items-center">{flip ? <>{dot}{line}</> : <>{line}{dot}</>}</div>;
}

function placePin(
  stage: HTMLElement | null,
  video: HTMLVideoElement | null,
  x: number,
  y: number,
  live: boolean,
): Pin | null {
  if (!stage) return null;
  const cw = stage.clientWidth;
  const ch = stage.clientHeight;
  let px = x * cw;
  let py = y * ch;
  if (live && video && video.videoWidth > 0) {
    const scale = Math.max(cw / video.videoWidth, ch / video.videoHeight);
    const dw = video.videoWidth * scale;
    const dh = video.videoHeight * scale;
    px = (cw - dw) / 2 + x * dw;
    py = (ch - dh) / 2 + y * dh;
  }
  const left = Math.min(cw - 120, Math.max(120, px));
  const top = Math.min(ch - 24, Math.max(24, py));
  return { x: left, y: top, above: top > 220 };
}

async function frameBlob(video: HTMLVideoElement) {
  const scale = Math.min(1, 960 / video.videoWidth);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(video.videoWidth * scale);
  canvas.height = Math.round(video.videoHeight * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not grab the frame.");
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.72));
  if (!blob) throw new Error("Could not grab the frame.");
  return blob;
}

function blobToDataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read the photo."));
    reader.readAsDataURL(blob);
  });
}
