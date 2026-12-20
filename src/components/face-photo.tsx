import type { Crop } from "@/lib/face-crop";

/** A private scan photo, cropped to the face. */
export function FacePhoto({
  src,
  width,
  height,
  crop,
  alt,
}: {
  src: string | null;
  width: number;
  height: number;
  crop: Crop;
  alt: string;
}) {
  const cw = crop.x1 - crop.x0;
  const ch = crop.y1 - crop.y0;
  return (
    <div
      className="relative overflow-hidden rounded-[var(--radius-md)] bg-deep"
      style={{ aspectRatio: `${cw * width} / ${ch * height}` }}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- short-lived private link, not for image optimisation
        <img
          src={src}
          alt={alt}
          className="absolute max-w-none"
          style={{
            width: `${100 / cw}%`,
            height: `${100 / ch}%`,
            left: `${(-crop.x0 / cw) * 100}%`,
            top: `${(-crop.y0 / ch) * 100}%`,
          }}
        />
      ) : (
        <p className="absolute inset-0 grid place-items-center p-4 text-center text-sm text-white/80">
          The photo link has expired. Reload the page to see it.
        </p>
      )}
    </div>
  );
}
