"use client";

import type { FaceLandmarker, HandLandmarker } from "@mediapipe/tasks-vision";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type DragEvent, type ReactNode } from "react";
import { Alert, Button, Card, Field } from "@/components/ui";
import { CAPTURE_PROBLEMS, type CaptureProblem, type CaptureReport } from "@/lib/assessments/capture";
import { checkFrame, loadFaceLandmarker, loadHandLandmarker } from "@/lib/capture/face-checks";
import type { ScanResult } from "@/lib/assessments/scan-result";

type Step = "age" | "photo" | "review";
type Facing = "user" | "environment";
type Live = CaptureProblem | "ready" | "hold" | "loading";
type Shot = { canvas: HTMLCanvasElement; url: string; report: CaptureReport; mirrored: boolean };
type PhotoState =
  | { kind: "idle" }
  | { kind: "checking"; name: string; size: number; url: string }
  | { kind: "error"; title: string; text: string };
type IconName = keyof typeof ICONS;
type Tip = { icon: IconName; title: string; text: string };

const MAX_FILE_MB = 20;
const MAX_SIDE = 1600;

const ICONS = {
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </>
  ),
  eye: (
    <>
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  face: (
    <>
      <path d="M3 8V5a2 2 0 0 1 2-2h3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3" />
      <path d="M9 9.5h.01M15 9.5h.01M9.5 15a3.5 3.5 0 0 0 5 0" />
    </>
  ),
  focus: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2v4M12 18v4M2 12h4M18 12h4" />
    </>
  ),
  place: (
    <>
      <path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z" />
      <circle cx="12" cy="9.5" r="2.5" />
    </>
  ),
  upload: <path d="M12 15V4M7 9l5-5 5 5M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />,
  camera: (
    <>
      <path d="M3 8a2 2 0 0 1 2-2h2l2-2h6l2 2h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
      <circle cx="12" cy="13" r="4" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </>
  ),
  back: <path d="M15 18l-6-6 6-6" />,
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5M12 8h.01" />
    </>
  ),
  image: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="3" />
      <circle cx="9" cy="9" r="2" />
      <path d="M21 15l-5-5L5 21" />
    </>
  ),
  flip: (
    <>
      <path d="M20 11a8 8 0 0 0-14.6-4.5L4 8" />
      <path d="M4 3v5h5" />
      <path d="M4 13a8 8 0 0 0 14.6 4.5L20 16" />
      <path d="M20 21v-5h-5" />
    </>
  ),
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  alert: <path d="M12 7v6M12 17h.01" />,
  drop: <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />,
  person: (
    <>
      <circle cx="12" cy="8.5" r="4" />
      <path d="M4.5 21c1.4-3.9 4.2-6 7.5-6s6.1 2.1 7.5 6" />
    </>
  ),
} satisfies Record<string, ReactNode>;

function Icon({ name, className = "size-5" }: { name: IconName; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {ICONS[name]}
    </svg>
  );
}

const COPY = {
  customer: {
    ageTitle: "Confirm your age",
    ageIntro: "Each analysis is saved as a new report with your age on the day. Older reports never change.",
    ageLabel: "Your age today",
    ageHint: "Change it if it's not right.",
    ageError: "Enter your age in whole years, 18 or over.",
    photoTitle: "Add a clear photo of your face",
    photoIntro: "Take one with your camera, or choose one you already have. We check it on this device first.",
    fileLabel: "Choose a photo of your face",
    cameraTitle: "Face photo",
    cameraHint: "Fit your face inside the oval. It turns green when you can take the photo.",
    tips: [
      { icon: "sun", title: "Face soft, even light", text: "Stand facing a window or a soft lamp. Avoid harsh shadows and bright light behind you." },
      { icon: "eye", title: "Look straight ahead", text: "Keep a relaxed expression, with your whole face inside the oval." },
      { icon: "face", title: "Show your whole face", text: "Take off glasses and hats, tie back your hair, and remove make-up if you can." },
      { icon: "focus", title: "Keep it sharp and natural", text: "Hold still. Use the original photo, with no filters or beauty mode." },
    ] satisfies Tip[],
  },
  clinic: {
    ageTitle: "Confirm the client's age",
    ageIntro: "Each analysis is saved as a new report with the client's age on the day. Older reports never change.",
    ageLabel: "Client's age today",
    ageHint: "Ask the client to confirm it.",
    ageError: "Enter the client's age in whole years, 18 or over.",
    photoTitle: "Add a clear photo of the client's face",
    photoIntro: "Use the camera, or choose a photo you already have. It's checked on this device first.",
    fileLabel: "Choose a photo of the client's face",
    cameraTitle: "Client photo",
    cameraHint: "Fit the client's face inside the oval. It turns green when you can take the photo.",
    tips: [
      { icon: "sun", title: "Use soft, even light", text: "Face the client towards a window or a soft light. Avoid harsh shadows and bright light behind them." },
      { icon: "place", title: "Same spot, same light", text: "Take every visit's photo in the same place and light, so photos can be compared fairly." },
      { icon: "face", title: "Show the whole face", text: "Glasses and hats off, hair tied back, and make-up removed if possible." },
      { icon: "focus", title: "Keep it sharp and natural", text: "Hold the camera still. No filters or beauty modes." },
    ] satisfies Tip[],
  },
};

const LIGHT_PROBLEMS: Live[] = ["tooDark", "tooBright", "uneven"];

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

function fileSize(bytes: number) {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function isHeic(file: File) {
  return /hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(file.name);
}

/** What the photo checks found, in plain words. Borderline light or focus passes, with a gentle note. */
function photoChecks(report: CaptureReport): { ok: boolean; title: string; text: string }[] {
  const m = report.measures;
  return [
    report.source === "camera"
      ? { ok: true, title: "Face centred", text: "Your whole face is inside the oval, looking straight ahead." }
      : { ok: true, title: "Whole face in view", text: "One face, looking straight at the camera." },
    m.sharpness < 40
      ? { ok: false, title: "Focus a little soft", text: "Usable, but holding still gives a sharper photo." }
      : { ok: true, title: "In focus", text: "Sharp enough to analyse." },
    m.brightness < 95
      ? { ok: false, title: "Lighting a little low", text: "Usable, but a brighter spot gives better results." }
      : m.brightness > 195
        ? { ok: false, title: "Lighting quite bright", text: "Usable, but softer light gives better results." }
        : { ok: true, title: "Good light", text: "Bright and even enough to analyse." },
  ];
}

function StepMeter({ step }: { step: 1 | 2 | 3 }) {
  return (
    <div className="flex items-center justify-end gap-3">
      <p className="text-sm text-muted">Step {step} of 3</p>
      <div className="flex gap-1.5" aria-hidden="true">
        {[1, 2, 3].map((n) => (
          <span key={n} className={`h-1.5 w-7 rounded-full ${n <= step ? "bg-action" : "bg-titanium/70"}`} />
        ))}
      </div>
    </div>
  );
}

function TipList({ tips }: { tips: Tip[] }) {
  return (
    <ul className="space-y-4">
      {tips.map((tip) => (
        <li key={tip.title} className="flex gap-4">
          <span className="grid size-10 shrink-0 place-items-center rounded-[var(--radius-sm)] bg-action/8 text-action">
            <Icon name={tip.icon} />
          </span>
          <span>
            <span className="block font-medium text-ink">{tip.title}</span>
            <span className="block text-sm text-muted">{tip.text}</span>
          </span>
        </li>
      ))}
    </ul>
  );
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
  const startFacing: Facing = audience === "customer" ? "user" : "environment";
  const router = useRouter();
  const [step, setStep] = useState<Step>("age");
  const [age, setAge] = useState(String(profileAge));
  const [ageError, setAgeError] = useState<string>();
  const [confirmed, setConfirmed] = useState<number | null>(null);
  const [photo, setPhoto] = useState<PhotoState>({ kind: "idle" });
  const [dragging, setDragging] = useState(false);
  const [message, setMessage] = useState<{ tone: "error" | "info"; text: string; retry?: boolean }>();
  const [cameraOpen, setCameraOpen] = useState(false);
  const [facing, setFacing] = useState<Facing>(startFacing);
  const [streamKey, setStreamKey] = useState(0);
  const [canFlip, setCanFlip] = useState(false);
  const [showTips, setShowTips] = useState(false);
  const [live, setLive] = useState<Live>("loading");
  const [captureNote, setCaptureNote] = useState<string>();
  const [shot, setShot] = useState<Shot>();
  const [sending, setSending] = useState(false);
  const [modelError, setModelError] = useState(false);
  const [modelReady, setModelReady] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const landmarkerRef = useRef<FaceLandmarker | null>(null);
  const handsRef = useRef<HandLandmarker | null>(null);
  const readySince = useRef<number | null>(null);
  const lastCentre = useRef<[number, number] | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const cameraButtonRef = useRef<HTMLButtonElement>(null);
  const checkRun = useRef(0);
  const dragDepth = useRef(0);
  const firstStep = useRef(true);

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

  // Move focus to the new step's heading, so screen readers announce it.
  useEffect(() => {
    if (firstStep.current) {
      firstStep.current = false;
      return;
    }
    headingRef.current?.focus();
  }, [step]);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);
  useEffect(() => stopCamera, [stopCamera]);

  // A photo preview from a file is a temporary link: release it when it's replaced.
  useEffect(() => {
    if (photo.kind !== "checking") return;
    const url = photo.url;
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  function continueFromAge() {
    const n = Number(age);
    if (!age.trim() || !Number.isInteger(n) || n < 18 || n > 120) {
      setAgeError(copy.ageError);
      return;
    }
    setAgeError(undefined);
    setConfirmed(n);
    setStep("photo");
  }

  async function openCamera(want: Facing = facing) {
    setPhoto({ kind: "idle" });
    setMessage(undefined);
    if (!navigator.mediaDevices?.getUserMedia) {
      setPhoto({ kind: "error", title: "The camera isn't available", text: "This browser can't use the camera here. Choose a photo instead." });
      return;
    }
    try {
      stopCamera();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: want === "user" ? "user" : { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 960 } },
        audio: false,
      });
      streamRef.current = stream;
      setFacing(want);
      setLive("loading");
      setCaptureNote(undefined);
      setStreamKey((k) => k + 1);
      setCameraOpen(true);
      navigator.mediaDevices
        .enumerateDevices()
        .then((devices) => setCanFlip(devices.filter((d) => d.kind === "videoinput").length > 1))
        .catch(() => setCanFlip(false));
    } catch (error) {
      setCameraOpen(false);
      setPhoto({ kind: "error", title: "The camera couldn't start", text: cameraError(error) });
    }
  }

  const closeCamera = useCallback(() => {
    stopCamera();
    setShowTips(false);
    setCameraOpen(false);
    window.setTimeout(() => cameraButtonRef.current?.focus(), 0);
  }, [stopCamera]);

  // While the camera is open: attach the stream, run the live checks about five times a second,
  // keep the page behind it still, and let Escape close it.
  useEffect(() => {
    if (!cameraOpen) return;
    const video = videoRef.current;
    if (!video || !streamRef.current) return;
    video.srcObject = streamRef.current;
    video.play().catch(() => {});
    closeRef.current?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeCamera();
    };
    window.addEventListener("keydown", onKey);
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
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [cameraOpen, streamKey, closeCamera]);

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
      const problem = outcome.problems[0] ?? "noFace";
      setLive(problem);
      setCaptureNote(`That photo can't be used. ${CAPTURE_PROBLEMS[problem]}`);
      return;
    }
    const report: CaptureReport = { source: "camera", ...outcome.report };
    const mirrored = facing === "user";
    stopCamera();
    setCameraOpen(false);
    setShowTips(false);
    canvas.toBlob(
      (b) => {
        if (!b) return;
        if (shot) URL.revokeObjectURL(shot.url);
        setShot({ canvas, url: URL.createObjectURL(b), report, mirrored });
        setMessage(undefined);
        setStep("review");
      },
      "image/jpeg",
      0.9,
    );
  }

  async function choosePhoto(file: File | undefined) {
    if (!file) return;
    const run = ++checkRun.current;
    setMessage(undefined);
    if (file.size > MAX_FILE_MB * 1024 * 1024) {
      setPhoto({
        kind: "error",
        title: "That photo is too large",
        text: `Photos can be up to ${MAX_FILE_MB} MB. Choose a smaller one, or take a new photo with the camera.`,
      });
      return;
    }
    setPhoto({ kind: "checking", name: file.name, size: file.size, url: URL.createObjectURL(file) });
    const finish = (next: PhotoState) => {
      if (run === checkRun.current) setPhoto(next);
    };
    const landmarker = landmarkerRef.current ?? (await loadFaceLandmarker().catch(() => null));
    const hands = handsRef.current ?? (await loadHandLandmarker().catch(() => null));
    if (!landmarker || !hands) {
      setModelError(true);
      finish({ kind: "idle" });
      return;
    }
    landmarkerRef.current = landmarker;
    handsRef.current = hands;
    let bitmap: ImageBitmap;
    try {
      bitmap = await createImageBitmap(file);
    } catch {
      finish({
        kind: "error",
        title: "We couldn't open that photo",
        text: isHeic(file)
          ? "This browser can't open HEIC photos. Choose a JPG or PNG, or take a new photo with the camera."
          : "Try a JPG or PNG photo, or take a new one with the camera.",
      });
      return;
    }
    if (run !== checkRun.current) {
      bitmap.close();
      return;
    }
    const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    if (Math.min(canvas.width, canvas.height) < 480) {
      finish({ kind: "error", title: "That photo is too small", text: "Use a larger photo, or take a new one with the camera." });
      return;
    }
    const outcome = checkFrame(landmarker, canvas, "upload", hands);
    if (outcome.problems.length || !outcome.report) {
      finish({ kind: "error", title: "That photo can't be used", text: CAPTURE_PROBLEMS[outcome.problems[0] ?? "noFace"] });
      return;
    }
    const report: CaptureReport = { source: "upload", ...outcome.report };
    canvas.toBlob(
      (b) => {
        if (!b || run !== checkRun.current) return;
        if (shot) URL.revokeObjectURL(shot.url);
        setShot({ canvas, url: URL.createObjectURL(b), report, mirrored: false });
        setPhoto({ kind: "idle" });
        setStep("review");
      },
      "image/jpeg",
      0.9,
    );
  }

  function cancelCheck() {
    checkRun.current++;
    setPhoto({ kind: "idle" });
  }

  function onDrag(e: DragEvent<HTMLDivElement>, kind: "enter" | "over" | "leave") {
    if (!e.dataTransfer.types.includes("Files")) return;
    e.preventDefault();
    if (kind === "enter") dragDepth.current++;
    if (kind === "leave") dragDepth.current = Math.max(0, dragDepth.current - 1);
    setDragging(dragDepth.current > 0 || kind === "over");
  }

  function onDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    dragDepth.current = 0;
    setDragging(false);
    if (!modelReady || photo.kind === "checking") return;
    void choosePhoto(e.dataTransfer.files?.[0]);
  }

  function retake() {
    setMessage(undefined);
    setStep("photo");
    if (shot?.report.source === "camera") void openCamera();
  }

  async function send() {
    if (!shot || confirmed === null) return;
    setSending(true);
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
    } catch {
      setMessage({ tone: "info", text: "The connection dropped. Nothing was saved. Please try again.", retry: true });
    }
    setSending(false);
  }

  const pillText =
    captureNote ??
    (live === "loading"
      ? "Getting the face checks ready…"
      : live === "ready"
        ? "Looks good. Take the photo."
        : live === "hold"
          ? "Hold still…"
          : CAPTURE_PROBLEMS[live]);
  const pillIcon: IconName = live === "ready" ? "check" : LIGHT_PROBLEMS.includes(live) ? "sun" : live === "loading" || live === "hold" ? "focus" : "face";
  const pillColour = live === "ready" ? "text-emerald-300" : LIGHT_PROBLEMS.includes(live) ? "text-amber-300" : "text-white/80";
  const canCapture = live === "ready";
  const headingClass = "font-display text-[26px] font-light leading-tight focus:outline-none sm:text-[30px]";

  return (
    <div className="space-y-6">
      {modelError && <Alert tone="error">The photo checks couldn&apos;t load. Check your connection and reload the page.</Alert>}

      {step === "age" && (
        <Card className="mx-auto max-w-xl space-y-6">
          <StepMeter step={1} />
          <div className="space-y-2">
            <h2 ref={headingRef} tabIndex={-1} className={headingClass}>
              {copy.ageTitle}
            </h2>
            <p className="text-muted">{copy.ageIntro}</p>
          </div>
          <form
            noValidate
            className="space-y-5"
            onSubmit={(e) => {
              e.preventDefault();
              continueFromAge();
            }}
          >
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
            <Button type="submit" className="w-full sm:w-auto">
              Continue
            </Button>
          </form>
        </Card>
      )}

      {step === "photo" && (
        <div className="space-y-6">
          <StepMeter step={2} />
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:items-start">
            <Card className="space-y-6">
              <div className="space-y-2">
                <h2 ref={headingRef} tabIndex={-1} className={headingClass}>
                  {copy.photoTitle}
                </h2>
                <p className="text-muted">{copy.photoIntro}</p>
              </div>

              <div
                data-testid="photo-drop"
                onDragEnter={(e) => onDrag(e, "enter")}
                onDragOver={(e) => onDrag(e, "over")}
                onDragLeave={(e) => onDrag(e, "leave")}
                onDrop={onDrop}
                className={`grid min-h-[340px] place-items-center rounded-[var(--radius-md)] border-2 border-dashed p-6 text-center transition-colors ${
                  dragging
                    ? "border-action bg-action/8"
                    : photo.kind === "error"
                      ? "border-error/50 bg-error/5"
                      : "border-titanium bg-surface/70"
                }`}
              >
                {dragging ? (
                  <div className="flex flex-col items-center gap-4" aria-hidden="true">
                    <span className="grid size-16 place-items-center rounded-full bg-action text-white">
                      <Icon name="drop" className="size-7" />
                    </span>
                    <p className="font-medium text-action">Drop your photo to check it</p>
                  </div>
                ) : photo.kind === "checking" ? (
                  <div role="status" className="w-full max-w-sm space-y-5 text-left">
                    <div className="flex items-center gap-4">
                      {/* eslint-disable-next-line @next/next/no-img-element -- local preview of the chosen file */}
                      <img
                        src={photo.url}
                        alt=""
                        className="aspect-[3/4] w-14 shrink-0 rounded-[50%] bg-titanium/40 object-cover"
                        onError={(e) => (e.currentTarget.style.visibility = "hidden")}
                      />
                      <div className="min-w-0">
                        <p className="truncate font-medium text-ink">{photo.name}</p>
                        <p className="text-sm text-muted">{fileSize(photo.size)} · Checking the photo on this device…</p>
                      </div>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-titanium/50" aria-hidden="true">
                      <div className="scan-progress h-full w-2/5 rounded-full bg-action" />
                    </div>
                    <button type="button" onClick={cancelCheck} className="min-h-11 text-sm font-medium text-action underline-offset-4 hover:underline">
                      Cancel
                    </button>
                  </div>
                ) : photo.kind === "error" ? (
                  <div role="alert" className="max-w-sm space-y-5 text-left">
                    <div className="flex gap-3">
                      <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full border-2 border-error text-error">
                        <Icon name="alert" className="size-4" />
                      </span>
                      <div>
                        <p className="font-medium text-error">{photo.title}</p>
                        <p className="mt-1 text-sm text-error/90">{photo.text}</p>
                      </div>
                    </div>
                    <div className="flex flex-col gap-3 sm:flex-row">
                      <Button type="button" onClick={() => fileRef.current?.click()} disabled={!modelReady}>
                        Choose another
                      </Button>
                      <Button ref={cameraButtonRef} type="button" variant="secondary" onClick={() => void openCamera()} disabled={!modelReady}>
                        Use camera
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-5">
                    <span className="grid aspect-[3/4] w-24 place-items-center rounded-[50%] border border-action/15 bg-action/5 text-chrome sm:w-28">
                      <Icon name="person" className="size-10" />
                    </span>
                    <div>
                      <p className="font-medium text-ink pointer-coarse:hidden">Drag a photo here</p>
                      <p className="text-sm text-muted pointer-coarse:hidden">or use one of these options</p>
                      <p className="font-medium text-ink pointer-fine:hidden">Take a photo, or choose one</p>
                      {shot && <p className="mt-1 text-sm text-success">Your photo is checked. Continue, or add another.</p>}
                    </div>
                    <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
                      <Button type="button" onClick={() => fileRef.current?.click()} disabled={!modelReady}>
                        <Icon name="upload" className="size-4" />
                        Choose photo
                      </Button>
                      <Button ref={cameraButtonRef} type="button" variant="secondary" onClick={() => void openCamera()} disabled={!modelReady}>
                        <Icon name="camera" className="size-4" />
                        Use camera
                      </Button>
                    </div>
                    <p className="text-xs text-muted">JPG, PNG or HEIC · up to {MAX_FILE_MB} MB</p>
                    {!modelReady && !modelError && (
                      <p role="status" className="text-sm text-muted">
                        Getting the photo checks ready. This takes a few seconds the first time.
                      </p>
                    )}
                  </div>
                )}
              </div>
              <input
                ref={fileRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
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
              <p className="flex items-start gap-2 text-sm text-muted">
                <Icon name="lock" className="mt-0.5 size-4 shrink-0 text-success" />
                Nothing leaves this device until you choose Use this photo.
              </p>
            </Card>

            <Card className="space-y-5">
              <h3 className="text-lg font-medium">For the best result</h3>
              <TipList tips={copy.tips} />
            </Card>
          </div>
          <div className="flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => setStep("age")}
              className="min-h-12 px-2 text-sm font-medium text-action underline-offset-4 hover:underline"
            >
              Back
            </button>
            <Button type="button" onClick={() => setStep("review")} disabled={!shot}>
              Continue
            </Button>
          </div>
        </div>
      )}

      {step === "review" && shot && (
        <div className="mx-auto max-w-md space-y-6">
          <StepMeter step={3} />
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label="Back to the photo step"
              onClick={() => setStep("photo")}
              disabled={sending}
              className="-ml-2 grid size-11 shrink-0 place-items-center rounded-full text-ink hover:bg-ink/5 disabled:opacity-50"
            >
              <Icon name="back" />
            </button>
            <h2 ref={headingRef} tabIndex={-1} className={headingClass}>
              Check your photo
            </h2>
          </div>
          <div className="mx-auto aspect-[3/4] w-56 overflow-hidden rounded-[50%] ring-4 ring-emerald-400 ring-offset-4 ring-offset-surface sm:w-64">
            {/* eslint-disable-next-line @next/next/no-img-element -- local preview of the photo just taken */}
            <img
              src={shot.url}
              alt={shot.report.source === "camera" ? "The photo you just took" : "The photo you chose"}
              className={`size-full object-cover ${shot.mirrored ? "-scale-x-100" : ""}`}
            />
          </div>
          <ul className="divide-y divide-line rounded-[var(--radius-md)] border border-line bg-raised px-5">
            {photoChecks(shot.report).map((c) => (
              <li key={c.title} className="flex items-center gap-4 py-4">
                <span
                  className={`grid size-9 shrink-0 place-items-center rounded-full ${
                    c.ok ? "bg-success/10 text-success" : "bg-[#fff4d6] text-demo"
                  }`}
                >
                  <Icon name={c.ok ? "check" : "alert"} className="size-4" />
                  <span className="sr-only">{c.ok ? "Passed:" : "Note:"}</span>
                </span>
                <span>
                  <span className="block font-medium text-ink">{c.title}</span>
                  <span className="block text-sm text-muted">{c.text}</span>
                </span>
              </li>
            ))}
          </ul>
          {message && <Alert tone={message.tone}>{message.text}</Alert>}
          <div className="flex flex-col gap-3">
            <Button type="button" onClick={send} disabled={sending}>
              {sending ? "Analysing…" : message?.retry ? "Try again" : "Use this photo"}
            </Button>
            <Button type="button" variant="secondary" onClick={retake} disabled={sending}>
              Retake
            </Button>
          </div>
        </div>
      )}

      {cameraOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="camera-title"
          className="fixed inset-0 z-50 bg-[radial-gradient(120%_80%_at_50%_30%,#16263d,#071426)] text-white"
        >
          <div className="relative mx-auto flex h-dvh w-full max-w-xl flex-col px-4 pb-[max(env(safe-area-inset-bottom),20px)] pt-[max(env(safe-area-inset-top),12px)]">
            <div className="grid grid-cols-[48px_1fr_48px] items-center">
              <button
                ref={closeRef}
                type="button"
                aria-label="Close the camera"
                onClick={closeCamera}
                className="grid size-12 place-items-center rounded-full bg-white/10 hover:bg-white/20"
              >
                <Icon name="back" />
              </button>
              <h2 id="camera-title" className="text-center text-base font-medium">
                {copy.cameraTitle}
              </h2>
              <button
                type="button"
                aria-label="Photo tips"
                aria-expanded={showTips}
                onClick={() => setShowTips((v) => !v)}
                className="grid size-12 place-items-center rounded-full bg-white/10 hover:bg-white/20"
              >
                <Icon name="info" />
              </button>
            </div>

            <p
              role="status"
              aria-live="polite"
              className="mx-auto mt-3 inline-flex max-w-full items-center gap-2 rounded-full bg-white/10 px-4 py-2 text-sm backdrop-blur"
            >
              <Icon name={pillIcon} className={`size-4 shrink-0 ${pillColour}`} />
              <span>{pillText}</span>
            </p>

            <div className="camera-stage mt-4 grid min-h-0 flex-1 place-items-center">
              <div className="camera-box relative overflow-hidden rounded-[var(--radius-lg)] bg-black/40">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  aria-label="Camera preview"
                  className={`absolute inset-0 size-full object-cover ${facing === "user" ? "-scale-x-100" : ""}`}
                />
                <svg viewBox="0 0 300 400" preserveAspectRatio="none" aria-hidden="true" className="absolute inset-0 size-full">
                  <defs>
                    <mask id="scan-oval-cut">
                      <rect width="300" height="400" fill="white" />
                      <ellipse cx="150" cy="195" rx="105" ry="140" fill="black" />
                    </mask>
                  </defs>
                  <rect width="300" height="400" fill="rgba(7,20,38,0.55)" mask="url(#scan-oval-cut)" />
                  <ellipse
                    cx="150"
                    cy="195"
                    rx="105"
                    ry="140"
                    fill="none"
                    strokeWidth={canCapture ? 4 : 3}
                    stroke={canCapture ? "#34d399" : "rgba(255,255,255,0.85)"}
                    strokeDasharray={canCapture ? undefined : "8 8"}
                  />
                </svg>
              </div>
            </div>

            <p className="mx-auto mt-4 max-w-sm text-center text-sm text-white/75">{copy.cameraHint}</p>

            <div className="mt-5 grid grid-cols-3 items-center">
              <button
                type="button"
                onClick={() => {
                  fileRef.current?.click();
                  closeCamera();
                }}
                className="grid justify-items-center gap-1.5 justify-self-start text-sm"
              >
                <span className="grid size-14 place-items-center rounded-[var(--radius-md)] bg-white/10 hover:bg-white/20">
                  <Icon name="image" className="size-6" />
                </span>
                Gallery
              </button>
              <button
                type="button"
                aria-label="Take photo"
                onClick={capture}
                disabled={!canCapture}
                className="grid size-20 place-items-center justify-self-center rounded-full border-4 border-white transition-opacity disabled:cursor-not-allowed disabled:opacity-40"
              >
                <span className="size-[60px] rounded-full bg-white" />
              </button>
              {canFlip ? (
                <button
                  type="button"
                  aria-label="Switch camera"
                  onClick={() => void openCamera(facing === "user" ? "environment" : "user")}
                  className="grid justify-items-center gap-1.5 justify-self-end text-sm"
                >
                  <span className="grid size-14 place-items-center rounded-[var(--radius-md)] bg-white/10 hover:bg-white/20">
                    <Icon name="flip" className="size-6" />
                  </span>
                  Flip
                </button>
              ) : (
                <span />
              )}
            </div>

            {showTips && (
              <div className="absolute inset-x-0 bottom-0 z-10 max-h-[80dvh] overflow-y-auto rounded-t-[var(--radius-lg)] bg-raised p-6 pb-[max(env(safe-area-inset-bottom),24px)] text-ink shadow-card">
                <h3 className="mb-4 text-lg font-medium">For the best result</h3>
                <TipList tips={copy.tips} />
                <Button type="button" className="mt-6 w-full" onClick={() => setShowTips(false)}>
                  Got it
                </Button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
