import { Card } from "@/components/ui";
import type { ConsultReport, SignReport, Tier } from "@/lib/report/consult";

/** Three small steps: few, some, more visible. Shown beside the words, never instead of them. */
function TierDots({ tier }: { tier: Tier }) {
  return (
    <span className="flex w-14 gap-1" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <span key={i} className={`h-1.5 flex-1 rounded-full ${i <= tier ? "bg-action" : "bg-titanium/50"}`} />
      ))}
    </span>
  );
}

function SignCard({ s }: { s: SignReport }) {
  return (
    <li className="space-y-3 rounded-[var(--radius-md)] border border-line bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-medium">
          {s.label}
          {s.clientConcern && <span className="ml-2 text-xs font-normal text-action">Your concern</span>}
        </h4>
        <span className="flex items-center gap-2 text-xs text-muted">
          {s.tierWord}
          <TierDots tier={s.tier} />
        </span>
      </div>
      <p className="text-sm">{s.observation}</p>
      <p className="text-sm text-muted">
        {s.meaning} {s.impact}
      </p>
      {s.care.length > 0 && (
        <div className="space-y-1.5 rounded-[var(--radius-sm)] bg-surface p-3">
          <p className="text-xs font-medium uppercase tracking-[0.08em] text-action">Care</p>
          <ul className="space-y-1.5 text-sm">
            {s.care.map((c) => (
              <li key={c.key}>
                {c.text}.{c.why && <span className="text-muted"> {c.why}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </li>
  );
}

function Column({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <div className="space-y-1.5">
      <h4 className="text-xs font-medium uppercase tracking-[0.08em] text-muted">{title}</h4>
      <ul className="space-y-1 text-sm">
        {items.map((t) => (
          <li key={t} className="first-letter:uppercase">
            {t}
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * The everyday report in a skin consultant's words: a short summary with three priorities, each
 * visible sign explained, and each face region in a few sentences. Staff see it while the wording
 * is a draft; clients only once a professional has approved it.
 */
export function SkinConsult({ report, draft }: { report: ConsultReport; draft: boolean }) {
  const visible = report.signs.filter((s) => s.tier > 0);
  const clear = report.signs.filter((s) => s.tier === 0);
  return (
    <div className="space-y-6">
      {draft && (
        <p className="rounded-[var(--radius-sm)] border border-dashed border-action/40 bg-surface px-4 py-2 text-sm text-muted">
          <strong className="font-medium text-ink">Draft wording ({report.version}).</strong> Shown to staff only. Clients
          see it once a named professional approves it.
        </p>
      )}

      <Card className="space-y-6">
        <div className="space-y-3">
          <h2 className="font-display text-2xl font-light">Your skin at a glance</h2>
          <p className="max-w-3xl leading-relaxed">{report.summary.overview}</p>
          {report.summary.photoNote && <p className="text-sm text-muted">{report.summary.photoNote}</p>}
        </div>
        <div className="grid gap-6 sm:grid-cols-3">
          <Column title="Looking good" items={report.summary.strengths} />
          <Column title="Main concerns" items={report.summary.concerns} />
          <Column title="Worth watching" items={report.summary.attention} />
        </div>
        <div className="space-y-3 border-t border-line pt-5">
          <h3 className="font-medium">Your three care priorities</h3>
          <ol className="grid gap-3 sm:grid-cols-3">
            {report.summary.priorities.map((p, i) => (
              <li key={p.key} className="space-y-1 rounded-[var(--radius-md)] bg-surface p-4">
                <p className="data text-xs text-action">0{i + 1}</p>
                <p className="text-sm font-medium">{p.text}.</p>
                <p className="text-sm text-muted">{p.why}</p>
              </li>
            ))}
          </ol>
        </div>
      </Card>

      {visible.length > 0 && (
        <Card className="space-y-4">
          <h2 className="font-display text-2xl font-light">What your skin shows</h2>
          <ul className="grid gap-4 md:grid-cols-2">
            {visible.map((s) => (
              <SignCard key={s.key} s={s} />
            ))}
          </ul>
          {clear.length > 0 && (
            <p className="text-sm text-muted">
              Few visible signs of: {clear.map((s) => s.label.toLowerCase()).join(", ")}.
            </p>
          )}
        </Card>
      )}

      {report.regions.length > 0 && (
        <Card className="space-y-4">
          <h2 className="font-display text-2xl font-light">Area by area</h2>
          <ul className="grid gap-x-8 gap-y-5 md:grid-cols-2">
            {report.regions.map((r) => (
              <li key={r.key} className="space-y-1">
                <h4 className="flex items-center gap-2 font-medium">
                  {r.label}
                  <TierDots tier={r.tier} />
                </h4>
                <p className="text-sm text-muted">{r.text}</p>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
