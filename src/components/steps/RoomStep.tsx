import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Camera, Check, ImageIcon, Loader2, Smartphone } from "lucide-react";
import QRCode from "qrcode";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { placeInRoom } from "@/lib/gemini";
import { openCamera, takePhoto } from "@/lib/camera";
import { PhotoProblem } from "@/lib/photoProblem";
import { consumeGenPoint, hasGenPoint } from "@/lib/quota";
import { supabase } from "@/lib/supabase";
import { useKeepAwake } from "@/lib/keepAwake";
import { t } from "@/lib/i18n";
import Logo from "@/components/Logo";

interface Props {
  product:                { images: string[]; description: string; name: string; id: string; category?: string | null; length_cm?: number | null; width_cm?: number | null; height_cm?: number | null };
  merchantId:             string;
  onResult:               (resultUrl: string) => void;
  onBack:                 () => void;
  onPhotoReady?:          (photo: string) => void;  // fires before processing — lets parent store room photo
  autoProcessPhoto?:      string;                    // if set, auto-process this photo on mount (regenerate)
  productImagesOverride?: string[];                  // when a variant is selected, use these images instead of product.images
  skipQuota?:             boolean;                   // true for the first (free) regeneration — don't consume a Gen Point
}

const isMobile =
  typeof navigator !== "undefined" &&
  (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));

type Phase = "idle" | "processing" | "error";

export default function RoomStep({ product, merchantId, onResult, onBack, onPhotoReady, autoProcessPhoto, productImagesOverride, skipQuota }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [phase, setPhase] = useState<Phase>("idle");
  const [cameraReady, setCameraReady] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [cameraKey, setCameraKey] = useState(0);         // counts restarts of the camera
  // After a failure: the photo to try again without paying twice
  const [again, setAgain] = useState<{ photo: string; token?: string } | null>(null);
  const [problem, setProblem] = useState<PhotoProblem | null>(null);   // the photo can't be used, or the table seems too big
  const owedRef = useRef(false);                         // a picture was allowed or paid for but never arrived
  useKeepAwake(phase === "processing");

  // QR / phone capture state (desktop only)
  const token = useMemo(() => crypto.randomUUID(), []);
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [phoneStatus, setPhoneStatus] = useState<"waiting" | "received">("waiting");

  // Include merchantId + productId so the phone can call Gemini directly
  const captureUrl = useMemo(
    () => `${window.location.origin}/capture/${token}/${merchantId}/${product.id}`,
    [token, merchantId, product.id]
  );
  const isLocalhost = window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1";

  // Generate QR code (amber on dark, on-brand)
  useEffect(() => {
    if (isMobile) return;
    QRCode.toDataURL(captureUrl, {
      width: 280,
      margin: 2,
      color: { dark: "#F59E0B", light: "#1c1c1c" },
    })
      .then(setQrDataUrl)
      .catch(console.error);
  }, [captureUrl]);

  // Subscribe to Supabase Realtime for phone photo
  useEffect(() => {
    if (isMobile) return;
    const channel = supabase
      .channel("room_captures:" + token)
      .on(
        "postgres_changes",
        {
          event: "*",  // catch both INSERT (first shot) and UPDATE (retry)
          schema: "public",
          table: "room_captures",
          filter: `token=eq.${token}`,
        },
        (payload) => {
          const row = payload.new as { photo?: string; result: string | null };
          if (row.result) {
            // Direct mode: phone already ran Gemini — just surface the result
            setPhoneStatus("received");
            onResult(row.result);
          } else if (row.photo && !row.result) {
            // Relay mode (legacy): desktop processes the photo
            setPhoneStatus("received");
            processRoomPhoto(row.photo, token);
          }
        }
      )
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [token]); // eslint-disable-line react-hooks/exhaustive-deps

  // Start camera on mobile
  useEffect(() => {
    if (!isMobile) return;
    if (autoProcessPhoto && !cameraKey) return;   // regenerate: re-running an existing photo — no camera needed
    let cancelled = false;
    (async () => {
      try {
        const stream = await openCamera();
        // Left the page while the camera was still starting: switch it off again.
        if (cancelled) { stream.getTracks().forEach((t) => t.stop()); return; }
        streamRef.current = stream;
        const video = videoRef.current;
        if (video) { video.srcObject = stream; await video.play(); setCameraReady(true); }
      } catch (err: unknown) {
        if (cancelled) return;
        const name = (err as { name?: string })?.name;
        setErrorMsg(name === "NotAllowedError" ? "Camera access denied." : `Camera error: ${name}`);
        setPhase("error");
      }
    })();
    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      setCameraReady(false);
    };
  }, [cameraKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-process on mount when regenerating (autoProcessPhoto set by parent)
  useEffect(() => {
    if (autoProcessPhoto) processRoomPhoto(autoProcessPhoto);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const processRoomPhoto = useCallback(
    async (roomPhoto: string, captureToken?: string, allowTight = false) => {
      onPhotoReady?.(roomPhoto);   // notify parent so it can store photo for regenerate
      setAgain(null);
      setProblem(null);
      setPhase("processing");
      try {
        // Check Gen Point quota before calling Gemini (fails open on server errors).
        // The first regeneration of a room photo is free — skipQuota is set by the parent.
        // A picture that never arrived is tried again without paying twice.
        // The point is only taken once the photo turns out to be usable.
        const charge = !skipQuota && !owedRef.current;
        const outOfPoints = () => { setErrorMsg(t("quotaExhausted")); setPhase("error"); };
        if (charge && !(await hasGenPoint(merchantId)).ok) return outOfPoints();
        let refused = false;
        const beforePicture = async () => {
          if (charge && !(await consumeGenPoint(merchantId)).ok) { refused = true; throw new Error(t("quotaExhausted")); }
          owedRef.current = true;
        };

        const activeImages = productImagesOverride ?? product.images;
        const result = await placeInRoom(
          activeImages, roomPhoto, product.name, product.description,
          { length_cm: product.length_cm ?? undefined, width_cm: product.width_cm ?? undefined, height_cm: product.height_cm ?? undefined },
          product.category,
          { allowTight, beforePicture },
        ).catch((err) => { if (refused) return null; throw err; });
        if (!result) return outOfPoints();
        owedRef.current = false;

        // Save compressed result back to room_captures so phone can display it
        if (captureToken) {
          compressDataUrl(result, 700, 0.70).then((compressed) => {
            supabase
              .from("room_captures")
              .update({ result: compressed })
              .eq("token", captureToken)
              .then(() => {
                // Auto-clean after 15 minutes
                setTimeout(() => {
                  supabase.from("room_captures").delete().eq("token", captureToken).then(() => {});
                }, 900_000);
              });
          });
        }

        onResult(result);
      } catch (err) {
        if (err instanceof PhotoProblem) setProblem(err);
        if (!(err instanceof PhotoProblem) || err.kind === "too_big") setAgain({ photo: roomPhoto, token: captureToken });
        setErrorMsg(err instanceof Error ? err.message : String(err));
        setPhase("error");
      }
    },
    [product, onResult, skipQuota, merchantId, productImagesOverride]
  );

  const handleCapture = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    const roomPhoto = takePhoto(video);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    processRoomPhoto(roomPhoto);
  }, [processRoomPhoto]);

  const handleGallery = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      e.target.value = "";
      streamRef.current?.getTracks().forEach((t) => t.stop());
      const reader = new FileReader();
      reader.onload = () => processRoomPhoto(reader.result as string);
      reader.readAsDataURL(file);
    },
    [processRoomPhoto]
  );

  // ── Processing ──────────────────────────────────────────────────────────────
  if (phase === "processing") {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center gap-6 px-6 text-center">
        <Logo />
        <Loader2 className="h-14 w-14 animate-spin text-primary" />
        <div>
          <p className="text-base font-medium text-foreground">{t("placingProduct")}</p>
          <p className="text-sm text-muted-foreground mt-1">{t("usually2030")}</p>
        </div>
      </div>
    );
  }

  // ── Error ───────────────────────────────────────────────────────────────────
  if (phase === "error") {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-5 px-6 text-center">
        <p className="font-serif text-xl text-primary">{problem?.title ?? t("somethingWrong")}</p>
        <p className={cn("text-sm max-w-xs", problem ? "text-muted-foreground" : "text-destructive")}>{errorMsg}</p>
        <div className="flex flex-wrap justify-center gap-3">
          {/* The same photo goes again; when it was paid for already, it costs nothing more. */}
          {again && (
            <Button onClick={() => { setErrorMsg(""); processRoomPhoto(again.photo, again.token, !!problem); }}>
              {problem ? t("showAnyway") : t("tryAgain")}
            </Button>
          )}
          <Button variant="outline" onClick={() => { setPhase("idle"); setErrorMsg(""); setProblem(null); setCameraKey((k) => k + 1); }}>
            {again || problem ? t("newPhoto") : t("tryAgain")}
          </Button>
          <Button variant="ghost" onClick={onBack}>
            <ArrowLeft className="h-4 w-4 mr-1" />{t("back")}
          </Button>
        </div>
      </div>
    );
  }

  // ── Mobile: live camera ─────────────────────────────────────────────────────
  if (isMobile) {
    return (
      <div className="relative w-full bg-black overflow-hidden" style={{ height: "100dvh" }}>
        <video ref={videoRef} playsInline muted className="absolute inset-0 w-full h-full object-cover" />

        {/* Top gradient for text readability — matches CapturePage */}
        <div
          className="absolute top-0 left-0 right-0 pointer-events-none"
          style={{ height: "55%", background: "linear-gradient(to bottom, rgba(0,0,0,0.82) 0%, rgba(0,0,0,0.45) 45%, rgba(0,0,0,0) 100%)" }}
        />

        {!cameraReady && (
          <div className="absolute inset-0 flex items-center justify-center">
            <Loader2 className="h-8 w-8 animate-spin text-white/60" />
          </div>
        )}

        {cameraReady && (
          <div className="absolute inset-0 flex flex-col items-center justify-between py-12 px-6 text-center">
            {/* Top: logo + title + subtitle */}
            <div className="flex flex-col items-center gap-4">
              <Logo />
              <div>
                <h1 className="text-2xl font-light text-primary"
                  style={{ textShadow: "0 1px 4px rgba(0,0,0,0.6)" }}>
                  {t("photographRoom")}
                </h1>
                <p className="text-sm text-white/70 mt-1 max-w-xs">
                  {t("pointHint")}
                </p>
              </div>
            </div>

            {/* Bottom: gallery + shutter + spacer */}
            <div className="flex flex-col items-center gap-4">
              <div className="flex items-center justify-center gap-8">
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="w-14 h-14 rounded-full border-2 border-white/60 bg-white/10 backdrop-blur-sm flex items-center justify-center active:scale-95 transition-transform shadow-lg"
                  aria-label="Choose from gallery"
                >
                  <ImageIcon className="h-6 w-6 text-white" />
                </button>
                <button
                  onClick={handleCapture}
                  className="w-20 h-20 rounded-full border-4 border-white bg-white/20 backdrop-blur-sm flex items-center justify-center active:scale-95 transition-transform shadow-lg"
                  aria-label="Take photo"
                >
                  <Camera className="h-9 w-9 text-white" />
                </button>
                <div className="w-14 h-14" />
              </div>
              <p className="text-xs text-white/50">{t("naturalLight")}</p>
            </div>
          </div>
        )}

        <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleGallery} />
      </div>
    );
  }

  // ── Desktop: QR code primary, upload secondary ──────────────────────────────
  return (
    <div className="flex flex-col">
      <header className="border-b border-border px-5 py-3 flex items-center justify-between">
        <button
          onClick={onBack}
          className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          {t("back")}
        </button>
        <Logo />
        <StepIndicator current={2} />
      </header>

      <main className="max-w-md mx-auto w-full px-6 py-5 flex flex-col gap-5 items-center text-center">
        <div>
          <h1 className="text-2xl text-primary mb-0.5">{t("photographRoom")}</h1>
          <p className="text-sm text-muted-foreground">
            {t("usePhoneScan")}
          </p>
        </div>

        {/* ── QR code (primary) ── */}
        <div className="flex flex-col items-center gap-3">
          {qrDataUrl ? (
            <div className="p-3 rounded-2xl bg-[#1c1c1c] border border-border shadow-lg">
              <img src={qrDataUrl} alt={t("scanToOpen")} width={248} height={248} />
            </div>
          ) : (
            <div className="w-[272px] h-[272px] rounded-2xl bg-secondary animate-pulse" />
          )}

          <div className="flex flex-col items-center gap-1">
            {phoneStatus === "received" ? (
              <p className="text-sm text-primary flex items-center gap-1.5 font-medium">
                <Check className="h-4 w-4" /> {t("photoReceived")}
              </p>
            ) : (
              <>
                <p className="text-sm font-medium flex items-center gap-1.5">
                  <Smartphone className="h-4 w-4 text-primary" />
                  {t("scanWithPhone")}
                </p>
                {isLocalhost ? (
                  <p className="text-xs text-amber-500 max-w-[240px]">
                    ⚠️ Open the app via your <strong>network IP</strong> (e.g.{" "}
                    <code className="font-mono">192.168.x.x:5173</code>) — phones can't reach{" "}
                    <code className="font-mono">localhost</code>
                  </p>
                ) : (
                  <p className="text-xs text-muted-foreground">{t("opensCamera")}</p>
                )}
              </>
            )}
          </div>
        </div>

        {/* ── Divider ── */}
        <div className="flex items-center gap-3 w-full">
          <div className="flex-1 h-px bg-border" />
          <span className="text-xs text-muted-foreground">{t("orUpload")}</span>
          <div className="flex-1 h-px bg-border" />
        </div>

        {/* ── File upload (secondary) ── */}
        <button
          onClick={() => fileInputRef.current?.click()}
          className={cn(
            "w-full flex items-center gap-3 rounded-lg border border-border hover:border-primary/40",
            "px-4 py-3 cursor-pointer transition-colors group text-left"
          )}
        >
          <div className="w-8 h-8 rounded-full bg-secondary flex items-center justify-center flex-shrink-0 group-hover:bg-primary/10 transition-colors">
            <ImageIcon className="h-4 w-4 text-muted-foreground group-hover:text-primary transition-colors" />
          </div>
          <div>
            <p className="text-sm font-medium text-foreground">{t("uploadRoomPhoto")}</p>
            <p className="text-xs text-muted-foreground">{t("jpgPng")}</p>
          </div>
        </button>

        <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleGallery} />
      </main>
    </div>
  );
}

function StepIndicator({ current }: { current: number }) {
  return (
    <div className="flex items-center gap-1.5">
      {[1, 2, 3].map((n) => (
        <div
          key={n}
          className={cn(
            "h-1.5 rounded-full transition-all",
            n === current ? "w-6 bg-primary" : n < current ? "w-3 bg-primary/40" : "w-3 bg-border"
          )}
        />
      ))}
    </div>
  );
}

/** Compress a data URL to max dimensions for mobile transfer */
function compressDataUrl(dataUrl: string, maxPx: number, quality: number): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxPx / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width  = Math.round(img.width  * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL("image/jpeg", quality));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}
