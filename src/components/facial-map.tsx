import { METRIC_INFO, ZONE_LABEL, type MetricKey, type Zone } from "@/lib/metrics";

export type MapRegion = { zone: Zone; outline: [number, number][][] };
export type ZoneMetric = { zone: Zone; key: MetricKey; score: number };

const ORDER: Zone[] = ["forehead", "under_eyes", "nose", "right_cheek", "left_cheek", "chin"];
const clamp = (v: number) => Math.min(1, Math.max(0, v));

/** The part of the photo around the measured zones, so the map shows the face rather than the whole photo. */
function faceCrop(regions: MapRegion[]) {
  const pts = regions.flatMap((r) => r.outline.flat());
  if (!pts.length) return { x0: 0, y0: 0, x1: 1, y1: 1 };
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const w = maxX - minX;
  const h = maxY - minY;
  return { x0: clamp(minX - w * 0.4), x1: clamp(maxX + w * 0.4), y0: clamp(minY - h * 0.45), y1: clamp(maxY + h * 0.3) };
}

/** The photo with the measured face zones drawn on it, plus the same information as a list. */
export function FacialMap({
  src,
  width,
  height,
  regions,
  zoneMetrics,
}: {
  src: string | null;
  width: number;
  height: number;
  regions: MapRegion[];
  zoneMetrics: ZoneMetric[];
}) {
  // Drawing units: 1000 across the full photo, and the same scale down it.
  const vbH = (1000 * height) / width;
  const crop = faceCrop(regions);
  const cw = crop.x1 - crop.x0;
  const ch = crop.y1 - crop.y0;
  const viewBox = `${crop.x0 * 1000} ${crop.y0 * vbH} ${cw * 1000} ${ch * vbH}`;
  const r = cw * 1000 * 0.04;

  const zones = ORDER.filter((z) => regions.some((reg) => reg.zone === z));
  const number = (z: Zone) => zones.indexOf(z) + 1;
  const centroid = (shapes: [number, number][][]) => {
    const pts = shapes[0];
    const x = pts.reduce((s, p) => s + p[0], 0) / pts.length;
    const y = pts.reduce((s, p) => s + p[1], 0) / pts.length;
    return [x * 1000, y * vbH] as const;
  };

  return (
    <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div
        className="relative overflow-hidden rounded-[var(--radius-md)] bg-deep"
        style={{ aspectRatio: `${cw * width} / ${ch * height}` }}
      >
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element -- short-lived private link, not for image optimisation
          <img
            src={src}
            alt="Your scan photo"
            className="absolute max-w-none"
            style={{
              width: `${100 / cw}%`,
              height: `${100 / ch}%`,
              left: `${(-crop.x0 / cw) * 100}%`,
              top: `${(-crop.y0 / ch) * 100}%`,
            }}
          />
        ) : (
          <p className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-white/80">
            The photo link has expired. Reload the page to see it.
          </p>
        )}
        <svg
          viewBox={viewBox}
          preserveAspectRatio="none"
          className="absolute inset-0 size-full"
          role="img"
          aria-label={`Facial map with ${zones.length} measured zones, listed next to the photo`}
        >
          {regions.map((reg) =>
            reg.outline.map((shape, i) => (
              <polygon
                key={`${reg.zone}-${i}`}
                points={shape.map(([x, y]) => `${x * 1000},${y * vbH}`).join(" ")}
                fill="rgba(53,217,245,0.14)"
                stroke="#35D9F5"
                strokeWidth={2}
                vectorEffect="non-scaling-stroke"
              />
            )),
          )}
          {regions.map((reg) => {
            const [x, y] = centroid(reg.outline);
            return (
              <g key={`label-${reg.zone}`}>
                <circle cx={x} cy={y} r={r} fill="#071426" stroke="#35D9F5" strokeWidth={r * 0.14} />
                <text x={x} y={y + r * 0.38} textAnchor="middle" fontSize={r * 1.05} fill="#ffffff" fontFamily="var(--font-mono)">
                  {number(reg.zone)}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
      <ol className="space-y-3">
        {zones.map((z) => {
          const items = zoneMetrics.filter((m) => m.zone === z);
          return (
            <li key={z} className="flex gap-3 rounded-[var(--radius-sm)] border border-line bg-white p-4">
              <span className="data grid size-7 shrink-0 place-items-center rounded-full bg-deep text-xs text-white">{number(z)}</span>
              <div>
                <p className="font-medium">{ZONE_LABEL[z]}</p>
                {items.length ? (
                  <ul className="mt-1 space-y-0.5 text-sm text-muted">
                    {items.map((m) => (
                      <li key={m.key}>
                        {METRIC_INFO[m.key].label}: <span className="data text-ink">{Math.round(m.score)}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1 text-sm text-muted">Included in the whole-face measurements.</p>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
