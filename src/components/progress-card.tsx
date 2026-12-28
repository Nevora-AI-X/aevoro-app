"use client";

import Link from "next/link";
import { Card } from "@/components/ui";
import { loadProgress } from "@/lib/progress/load";
import { createClient } from "@/lib/supabase/client";
import { live } from "@/components/live";

const MARK = { less_visible: "Less visible", about_the_same: "About the same", more_visible: "More visible" } as const;

/** Progress across the customer's scans: neutral words, only between photos fair to compare. */
export const ProgressCard = live(async (_query, { customerId, hrefFor, staff }: { customerId: string; hrefFor: (id: string) => string; staff: boolean }) => {
  const supabase = createClient();
  const p = await loadProgress(supabase, customerId);
  if (!p) return null;
  const apart = p.daysApart === 0 ? "the same day" : p.daysApart === 1 ? "1 day apart" : `${p.daysApart} days apart`;
  return (
    <Card className="space-y-4">
      <div className="space-y-1">
        <h2 className="font-display text-2xl font-light">{staff ? "Progress" : "Your progress"}</h2>
        {p.comparable ? (
          <p className="text-sm text-muted">
            <Link href={hrefFor(p.baselineId!)} className="text-action underline-offset-4 hover:underline">
              Skin analysis {p.baselineNumber}
            </Link>{" "}
            compared with{" "}
            <Link href={hrefFor(p.latestId)} className="text-action underline-offset-4 hover:underline">
              skin analysis {p.latestNumber}
            </Link>
            , {apart}.
          </p>
        ) : (
          <p className="text-sm text-muted">
            The latest photo can&apos;t be fairly compared with an earlier one, so no change is shown. {p.reasons.join(" ")} For a fair
            comparison, take the next photo in the same place and light, facing the camera, without make-up.
          </p>
        )}
      </div>
      {p.comparable && (
        <ul className="divide-y divide-line">
          {p.concerns.length ? (
            p.concerns.map((c) => (
              <li key={c.module} className="flex items-baseline justify-between gap-4 py-2 text-sm">
                <span>{c.title}</span>
                <span className="font-medium">{MARK[c.direction]}</span>
                {staff && <span className="data text-muted">{`${c.before} → ${c.after} over ${c.regions}`}</span>}
              </li>
            ))
          ) : (
            <li className="py-2 text-sm text-muted">No visible signs to follow in these photos.</li>
          )}
        </ul>
      )}
      {p.alongside.length > 0 && (
        <div className="space-y-1 text-sm">
          <p className="font-medium">Also between these scans</p>
          <ul className="list-disc pl-5 text-muted">
            {p.alongside.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </div>
      )}
      {p.cautions.length > 0 && <p className="text-sm text-muted">{p.cautions.join(" ")}</p>}
      <p className="text-xs text-muted">{p.note}</p>
    </Card>
  );
});
