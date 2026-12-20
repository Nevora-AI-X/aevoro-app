"use client";

import type { FaceLandmarker, HandLandmarker } from "@mediapipe/tasks-vision";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Button, Field } from "@/components/ui";
import { CAPTURE_PROBLEMS, type CaptureProblem, type CaptureReport } from "@/lib/assessments/capture";
import { checkFrame, loadFaceLandmarker, loadHandLandmarker } from "@/lib/capture/face-checks";
import type { ScanResult } from "@/lib/assessments/scan-result";

type Step = "intro" | "camera" | "review" | "sending";
type Shot = { canvas: HTMLCanvasElement; url: string; report: CaptureReport };

const TIPS = {
  customer: [
    "Take off glasses, and remove make-up if you can.",
    "Tie your hair back so your forehead shows, and keep your hands away from your face.",
    "Face a window or a soft light, not a bright light behind you.",
    "Don't use filters or beauty modes.",
  ],
  clinic: [
    "Ask the client to take off glasses and remove make-up if they can.",
    "Tie the client's hair back so the forehead shows, and ask them to keep their hands away from their face.",
    "Use the same spot and the same light at every visit, so photos can be compared fairly.",
    "Don't use filters or beauty modes.",
  ],
};

const COPY = {
  customer: {
    ageLabel: "Your age today",
    ageHint: "This report keeps your age on the day of the scan. Change it if it's not right.",
    ageError: "Enter your age in whole years, 18 or over.",
    fileLabel: "Choose a photo of your face",
  },
  clinic: {
    ageLabel: "Client's age today",
    ageHint: "Ask the client to confirm their age. The report keeps the age on the day of the scan.",
    ageError: "Enter the client's age in whole years, 18 or over.",
    fileLabel: "Choose a photo of the client's face",
  },
};

const MAX_SIDE = 1600;

function toJpeg(canvas: HTMLCanvasElement): Promise<Blob> {
  const scale = Math.min(1, MAX_SIDE / Math.max(canvas.width, canvas.height));
  const out = document.createElement("canvas");
  out.width = Math.round(canvas.width * scale);
  out.height = Math.round(canvas.height * scale);
  out.getContext("2d")!.drawImage(canvas, 0, 0, out.width, out.height);
  // Re-drawing on a canvas also drops the photo's location and other metadata before upload.
  return new Promise((resolve, reject) => out.toBlob((b) => (b ? resolve(b) : reject(new Error("encode"))), "image/jpeg", 0.92));
}

function cameraError(error: unknown) {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError")
    return "Camera access is blocked. Allow the camera for this site in your browser settings, or choose a photo instead.";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "We couldn't find a camera. Choose a photo instead.";
  if (name === "NotReadableError") return "Your camera is being used by another app. Close it and try again.";
  return "We couldn't start the camera. Choose a photo instead.";
}

export function ScanFlow({
  age: profileAge,
  submit,
  audience = "customer",
}: {
  age: number;
  /** Saves the photo as a new analysis. */
  submit: (form: FormData) => Promise<ScanResult>;
  /** Customers photograph themselves; clinic staff photograph a client with the back camera. */
  audience?: "customer" | "clinic";
}) {
  const copy = COPY[audience];
  const selfie = audience === "customer";
  const router = useRouter();
  const [step, setStep] = useState<Step>("intro");
  const [age, setAge] = useState(String(profileAge));
  const [ageError, setAgeError] = useState<string>();
  const [message, setMessage] = useState<{ tone: "error" | "info"; text: string; retry?: boolean }>();
  const [live, setLive] = useState<CaptureProblem | "ready" | "hold" | "loading">("loading");
  const [shot, setShot] = useState<Shot>();
  const [modelError, setModelError] = useState(false);
  const [modelReady, setModelReady] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const landmarkerRef = useRef<FaceLandmarker | null>(null);
  const handsRef = useRef<HandLandmarker | null>(null);
  const readySince = useRef<number | null>(null);
  const lastCentre = useRef<[number, number] | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // Start loading the photo checks (face and hand models) as soon as the page opens.
  useEffect(() => {
    Promise.all([loadFaceLandmarker(), loadHandLandmarker()])
      .then(([face, hands]) => {
        landmarkerRef.current = face;
        handsRef.current = hands;
        setModelReady(true);
      })
      .catch(() => setModelError(true));
  }, []);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);
  useEffect(() => stopCamera, [stopCamera]);

  function confirmedAge() {
    const n = Number(age);
    if (!Number.isInteger(n) || n < 18 || n > 120) {
      setAgeError(copy.ageError);
      return null;
    }
    setAgeError(undefined);
    return n;
  }

  async function openCamera() {
    if (confirmedAge() === null) return;
    setMessage(undefined);
    if (!navigator.mediaDevices?.getUserMedia) {
      setMessage({ tone: "error", text: "This browser can't use the camera here. Choose a photo instead." });
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: selfie ? "user" : { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 960 } },
        audio: false,
      });
      streamRef.current = stream;
      setLive("loading");
      setStep("camera");
    } catch (error) {
      setMessage({ tone: "error", text: cameraError(error) });
    }
  }

  // Attach the stream once the video element exists, then run the live checks about five times a second.
  useEffect(() => {
    if (step !== "camera") return;
    const video = videoRef.current;
    if (!video || !streamRef.current) return;
    video.srcObject = streamRef.current;
    video.play().catch(() => {});
    let stopped = false;
    const timer = window.setInterval(() => {
      const landmarker = landmarkerRef.current;
      if (stopped || !landmarker || video.readyState < 2) return;
      const outcome = checkFrame(landmarker, video, "live", handsRef.current);
      const moved =
        outcome.centre && lastCentre.current
          ? Math.hypot(outcome.centre[0] - lastCentre.current[0], outcome.centre[1] - lastCentre.current[1]) > 0.02
          : false;
      lastCentre.current = outcome.centre ?? null;
      if (outcome.problems.length) {
        readySince.current = null;
        setLive(outcome.problems[0]);
      } else if (moved) {
        readySince.current = null;
        setLive("hold");
      } else {
        readySince.current ??= performance.now();
        // Ready only after the face has stayed still and in place for a moment.
        setLive(performance.now() - readySince.current >= 600 ? "ready" : "hold");
      }
    }, 200);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [step]);

  function capture() {
    const video = videoRef.current;
    const landmarker = landmarkerRef.current;
    if (!video || !landmarker) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d")!.drawImage(video, 0, 0);
    const outcome = checkFrame(landmarker, canvas, "still", handsRef.current);
    if (outcome.problems.length || !outcome.report) {
      setLive(outcome.problems[0] ?? "noFace");
      setMessage({ tone: "error", text: `That photo can't be used. ${CAPTURE_PROBLEMS[outcome.problems[0] ?? "noFace"]}` });
      return;
    }
    stopCamera();
    setMessage(undefined);
    canvas.toBlob((b) => {
      if (!b) return;
      setShot({ canvas, url: URL.createObjectURL(b), report: { source: "camera", ...outcome.report! } });
      setStep("review");
    }, "image/jpeg", 0.9);
  }

  async function choosePhoto(file: File | undefined) {
    if (!file || confirmedAge() === null) return;
    setMessage(undefined);
    const landmarker = landmarkerRef.current ?? (await loadFaceLandmarker().catch(() => null));
    const hands = handsRef.current ?? (await loadHandLandmarker().catch(() => null));
    if (!landmarker || !hands) {
      setModelError(true);
      return;
    }
    landmarkerRef.current = landmarker;
    handsRef.current = hands;
    let bitmap: ImageBitmap;
    try {
      bitmap = await createImageBitmap(file);
    } catch {
      setMessage({ tone: "error", text: "We couldn't open that photo. Try a JPEG or PNG photo, or use the camera." });
      return;
    }
    const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    if (Math.min(canvas.width, canvas.height) < 480) {
      setMessage({ tone: "error", text: "That photo is too small. Use the camera or a larger photo." });
      return;
    }
    const outcome = checkFrame(landmarker, canvas, "upload", hands);
    if (outcome.problems.length || !outcome.report) {
      setMessage({ tone: "error", text: `That photo can't be used. ${CAPTURE_PROBLEMS[outcome.problems[0] ?? "noFace"]}` });
      return;
    }
    canvas.toBlob((b) => {
      if (!b) return;
      setShot({ canvas, url: URL.createObjectURL(b), report: { source: "upload", ...outcome.report! } });
      setStep("review");
    }, "image/jpeg", 0.9);
  }

  function retake() {
    if (shot) URL.revokeObjectURL(shot.url);
    setShot(undefined);
    setMessage(undefined);
    setStep("intro");
  }

  async function send() {
    const confirmed = confirmedAge();
    if (!shot || confirmed === null) return;
    setStep("sending");
    setMessage(undefined);
    try {
      const form = new FormData();
      form.set("photo", await toJpeg(shot.canvas), "scan.jpg");
      form.set("capture", JSON.stringify(shot.report));
      form.set("age", String(confirmed));
      const result = await submit(form);
      if (result.ok) {
        router.push(result.href);
        return;
      }
      setMessage({ tone: result.retry ? "info" : "error", text: result.message, retry: result.retry });
      setStep("review");
    } catch {
      setMessage({ tone: "info", text: "The connection dropped. Nothing was saved. Please try again.", retry: true });
      setStep("review");
    }
  }

  const liveText =
    live === "loading"
      ? "Getting the face checks ready…"
      : live === "ready"
        ? "Looks good. Take the photo."
        : live === "hold"
          ? "Hold still…"
          : CAPTURE_PROBLEMS[live];
  const canCapture = live === "ready";

  return (
    <div className="space-y-6">
      {modelError && (
        <Alert tone="error">The photo checks couldn&apos;t load. Check your connection and reload the page.</Alert>
      )}
      {message && <Alert tone={message.tone}>{message.text}</Alert>}

      {step === "intro" && (
        <div className="grid gap-8 lg:grid-cols-[1.2fr_1fr]">
          <div className="space-y-4">
            <h2 className="font-display text-2xl font-light">Before you start</h2>
            <ul className="space-y-3">
              {TIPS[audience].map((tip) => (
                <li key={tip} className="flex gap-3">
                  <span aria-hidden="true" className="mt-2 size-1.5 shrink-0 rounded-full bg-action" />
                  <span>{tip}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="space-y-5">
            <Field
              label={copy.ageLabel}
              name="age"
              type="number"
              inputMode="numeric"
              min={18}
              max={120}
              value={age}
              onChange={(e) => setAge(e.target.value)}
              hint={copy.ageHint}
              errors={ageError ? [ageError] : undefined}
            />
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
              <Button type="button" onClick={openCamera} disabled={!modelReady}>
                Open camera
              </Button>
              <Button type="button" variant="secondary" onClick={() => fileRef.current?.click()} disabled={!modelReady}>
                Choose a photo
              </Button>
              <input
                ref={fileRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/heic"
                className="sr-only"
                tabIndex={-1}
                aria-label={copy.fileLabel}
                data-testid="photo-input"
                disabled={!modelReady}
                onChange={(e) => {
                  void choosePhoto(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </div>
            {!modelReady && !modelError && (
              <p role="status" className="text-sm text-muted">
                Getting the photo checks ready. This takes a few seconds the first time.
              </p>
            )}
          </div>
        </div>
      )}

      {step === "camera" && (
        <div className="mx-auto max-w-md space-y-4">
          <div className="relative aspect-[3/4] overflow-hidden rounded-[var(--radius-lg)] bg-deep">
            <video
              ref={videoRef}
              playsInline
              muted
              aria-label="Camera preview"
              className={`absolute inset-0 size-full object-cover ${selfie ? "-scale-x-100" : ""}`}
            />
            <svg viewBox="0 0 300 400" preserveAspectRatio="none" aria-hidden="true" className="absolute inset-0 size-full">
              <defs>
                <mask id="oval-cut">
                  <rect width="300" height="400" fill="white" />
                  <ellipse cx="150" cy="195" rx="105" ry="140" fill="black" />
                </mask>
              </defs>
              <rect width="300" height="400" fill="rgba(7,20,38,0.55)" mask="url(#oval-cut)" />
              <ellipse
                cx="150"
                cy="195"
                rx="105"
                ry="140"
                fill="none"
                strokeWidth="3"
                stroke={live === "ready" ? "#35D9F5" : "rgba(255,255,255,0.8)"}
                strokeDasharray={live === "ready" ? undefined : "8 8"}
              />
            </svg>
          </div>
          <p role="status" aria-live="polite" className="min-h-12 text-center text-base">
            {liveText}
          </p>
          <div className="flex flex-col gap-3 sm:flex-row sm:justify-center">
            <Button type="button" onClick={capture} disabled={!canCapture}>
              Take photo
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                stopCamera();
                setStep("intro");
              }}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}

      {(step === "review" || step === "sending") && shot && (
        <div className="mx-auto max-w-md space-y-4">
          {/* eslint-disable-next-line @next/next/no-img-element -- local preview of the photo just taken */}
          <img
            src={shot.url}
            alt="The photo you just took"
            className={`w-full rounded-[var(--radius-lg)] ${selfie && shot.report.source === "camera" ? "-scale-x-100" : ""}`}
          />
          <p className="text-center text-sm text-success">Photo checks passed: one face, centred, straight, sharp and well lit.</p>
          <div className="flex flex-col gap-3 sm:flex-row sm:justify-center">
            <Button type="button" onClick={send} disabled={step === "sending"}>
              {step === "sending" ? "Analysing…" : message?.retry ? "Try again" : "Use this photo"}
            </Button>
            <Button type="button" variant="secondary" onClick={retake} disabled={step === "sending"}>
              Retake
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
