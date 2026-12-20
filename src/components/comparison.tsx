import { FacePhoto } from "@/components/face-photo";
import { Alert } from "@/components/ui";
import type { PhotoSummary } from "@/lib/assessments/summary";
import { compareAssessments } from "@/lib/compare";
import { formatDateTime } from "@/lib/format";
import { sessionLabel, TIMING_LABEL } from "@/lib/treatments";

function Side({ p, tag, href }: { p: PhotoSummary; tag: string; href: string }) {
  return (
    <figure className="min-w-0 space-y-3">
      {p.photo ? (
        <FacePhoto
          src={p.photo.url}
          width={p.photo.width}
          height={p.photo.height}
          crop={p.photo.crop}
          alt={`${tag} photo, skin analysis ${p.number}`}
        />
      ) : (
        <div className="grid aspect-[4/5] place-items-center rounded-[var(--radius-md)] border border-line bg-white p-4 text-center text-sm text-muted">
          This photo was deleted at the customer&apos;s request.
        </div>
      )}
      <figcaption className="space-y-1 text-sm">
        <p className="eyebrow">{tag}</p>
        <a href={href} className="font-medium text-action underline-offset-4 hover:underline">
          Skin analysis {p.number}
        </a>
        <p className="text-muted">
          {formatDateTime(p.assessedAt)} · age {p.age}
        </p>
        {p.treatment && (
          <p className="text-muted">
            {sessionLabel(p.treatment.name, p.treatment.session)}
            {p.timing ? ` · ${TIMING_LABEL[p.timing].toLowerCase()}` : ""}
          </p>
        )}
      </figcaption>
    </figure>
  );
}

/** Two analyses side by side. Score changes appear only when the photos are fair to compare. */
export function ComparisonView({
  a,
  b,
  hrefFor,
}: {
  a: PhotoSummary;
  b: PhotoSummary;
  /** Where each analysis opens, for this viewer. */
  hrefFor: (id: string) => string;
}) {
  const [first, second] = Date.parse(a.assessedAt) <= Date.parse(b.assessedAt) ? [a, b] : [b, a];
  const c = compareAssessments(first, second);
  const demo = first.isDemo || second.isDemo;
  const levels = [first, second].some((p) => p.metrics.some((m) => m.reading.level));
  const apart = c.daysApart === 0 ? "the same day" : c.daysApart === 1 ? "1 day apart" : `${c.daysApart} days apart`;

  return (
    <div className="space-y-6">
      {demo && (
        <Alert tone="demo">
          <strong className="font-semibold">DEMO DATA.</strong> These numbers come from the test engine, so any difference
          between them means nothing about the skin.
        </Alert>
      )}
      {c.comparable ? (
        <Alert tone="info">
          <strong className="font-semibold">Comparable photos.</strong> Taken {apart}, in similar conditions, and read by
          the same engine version.
        </Alert>
      ) : (
        <Alert tone="error">
          <strong className="font-semibold">Not comparable.</strong> {c.reasons.join(" ")} The results are shown side by side,
          but no change is worked out.
        </Alert>
      )}

      <div className="grid grid-cols-2 gap-4 sm:gap-8">
        <Side p={first} tag="Earlier" href={hrefFor(first.id)} />
        <Side p={second} tag="Later" href={hrefFor(second.id)} />
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Results in the earlier and later photo</caption>
          <thead>
            <tr className="border-b border-line text-muted">
              <th scope="col" className="py-2 pr-2 font-normal">
                {levels ? "Sign" : "Measurement"}
              </th>
              <th scope="col" className="px-2 py-2 text-right font-normal sm:px-3">
                Earlier
              </th>
              <th scope="col" className="px-2 py-2 text-right font-normal sm:px-3">
                Later
              </th>
              <th scope="col" className="py-2 pl-2 text-right font-normal sm:pl-3">
                Change
              </th>
            </tr>
          </thead>
          <tbody>
            {c.rows.map((r) => (
              <tr key={r.key} className="border-b border-line">
                <th scope="row" className="py-2.5 pr-2 font-medium">
                  {r.label}
                </th>
                <td className="data px-2 py-2.5 text-right sm:px-3">{r.a ?? "—"}</td>
                <td className="data px-2 py-2.5 text-right sm:px-3">{r.b ?? "—"}</td>
                <td className="data py-2.5 pl-2 text-right sm:pl-3">{r.change ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {c.cautions.length > 0 && (
        <ul className="space-y-2 text-sm text-muted">
          {c.cautions.map((x) => (
            <li key={x} className="flex gap-3">
              <span aria-hidden="true" className="mt-2 size-1.5 shrink-0 rounded-full bg-muted" />
              <span>{x}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="text-sm text-muted">
        {levels
          ? "Levels are an AI model's observations of how visible each sign is in each photo: few, some or more visible signs. A different level is not proof"
          : "Scores run from 0 to 100. A higher score means fewer visible signs in that photo. A change in score is not proof"}{" "}
        that the skin itself changed: light, camera, angle and make-up all affect photos. This is not a medical assessment.
      </p>
    </div>
  );
}
