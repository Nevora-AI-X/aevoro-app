import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { QuotesCard } from "@/components/quotes-card";
import { ProgressCard } from "@/components/progress-card";
import { Card, Eyebrow, PageTitle } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { formatDate, formatDateTime } from "@/lib/format";
import { CONCERNS, labelFor, SKIN_TYPES } from "@/lib/options";
import { createClient } from "@/lib/supabase/server";
import { areasText, one, sessionLabel, TIMING_LABEL, toVisit, VISIT_SELECT, type Embedded } from "@/lib/treatments";
import { createVisit } from "./actions";
import { VisitForm } from "./visit-form";

export const metadata: Metadata = { title: "Client record" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** "YYYY-MM-DDTHH:mm" in Malaysia time, for a datetime field. */
function clinicNow() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kuala_Lumpur",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

function Info({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div>
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="mt-0.5 whitespace-pre-line">{value || "—"}</dd>
    </div>
  );
}

async function ClientRecord({ params }: { params: PageProps<"/clinic/customers/[id]">["params"] }) {
  const [, { id }] = await Promise.all([requireStaff(), params]);
  if (!UUID.test(id)) notFound();
  const supabase = await createClient();

  // Opening a record is audited. The call fails if this professional may not see the client.
  const { error: denied } = await supabase.rpc("log_customer_view", { p_customer: id, p_page: "record" });
  if (denied) notFound();

  const [{ data: profile }, { data: customer }, { data: visitRows }, { data: assessments }, { data: types }] = await Promise.all([
    supabase.from("current_profiles").select("*").eq("customer_id", id).maybeSingle(),
    supabase.from("customers").select("customer_code, status").eq("id", id).maybeSingle(),
    supabase.from("treatment_sessions").select(VISIT_SELECT).eq("customer_id", id).order("performed_at", { ascending: false }),
    supabase
      .from("skin_assessments")
      .select("id, assessment_number, assessed_at, age_at_assessment, is_demo, treatment_photos(timing)")
      .eq("customer_id", id)
      .eq("status", "completed")
      .order("assessed_at", { ascending: false }),
    supabase.from("treatment_types").select("id, name").eq("active", true).order("sort_order"),
  ]);
  if (!profile || !customer) notFound();
  const visits = (visitRows ?? []).map((r) => toVisit(r as never));
  const active = customer.status === "active";

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <Eyebrow>Client record</Eyebrow>
        <PageTitle>{profile.full_name}</PageTitle>
        <p className="text-muted">
          <span className="data text-ink">{customer.customer_code}</span> · age {profile.age_years}
          {!active && " · this account is being deleted"}
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Card className="space-y-5">
          <h2 className="font-display text-2xl font-light">Record a treatment visit</h2>
          {active ? (
            <VisitForm
              action={createVisit.bind(null, id)}
              treatments={(types ?? []).map((t) => ({ value: t.id, label: t.name }))}
              now={clinicNow()}
            />
          ) : (
            <p className="text-muted">New visits can&apos;t be recorded while the account is being deleted.</p>
          )}
        </Card>
        <Card className="space-y-4">
          <h2 className="font-display text-2xl font-light">About the client</h2>
          <dl className="space-y-3">
            <Info label="Main concerns" value={profile.main_concerns.map((c: string) => labelFor(CONCERNS, c)).join(", ")} />
            <Info label="Skin type" value={profile.skin_type ? labelFor(SKIN_TYPES, profile.skin_type) : null} />
            <Info label="Sensitivities or allergies" value={profile.sensitivities} />
            <Info label="Previous treatments" value={profile.previous_treatments} />
            <Info label="Skincare routine" value={profile.skincare_routine} />
          </dl>
        </Card>
      </div>

      <QuotesCard customerId={id} staff />

      <ProgressCard customerId={id} hrefFor={(a) => `/clinic/assessments/${a}`} staff />

      <Card className="space-y-4">
        <h2 className="font-display text-2xl font-light">Treatment visits</h2>
        {visits.length === 0 ? (
          <p className="text-muted">No visits recorded yet.</p>
        ) : (
          <ul className="divide-y divide-line">
            {visits.map((v) => (
              <li key={v.id} className="flex flex-wrap items-baseline justify-between gap-3 py-3">
                <div className="min-w-0">
                  <Link href={`/clinic/sessions/${v.id}`} className={`font-medium underline-offset-4 hover:underline ${v.status === "active" ? "text-action" : "text-muted line-through"}`}>
                    {sessionLabel(v.treatment, v.sessionNumber)}
                  </Link>
                  <p className="text-sm text-muted">
                    {formatDateTime(v.performedAt)} · {areasText(v.areas)}
                    {v.status === "entered_in_error" && " · entered in error"}
                  </p>
                </div>
                <p className="text-sm text-muted">
                  {v.photos.length === 1 ? "1 photo" : `${v.photos.length} photos`}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="font-display text-2xl font-light">Skin analyses</h2>
          {(assessments?.length ?? 0) >= 2 && (
            <Link href={`/clinic/customers/${id}/compare`} className="text-action underline-offset-4 hover:underline">
              Compare two analyses
            </Link>
          )}
        </div>
        {!assessments?.length ? (
          <p className="text-muted">No skin analyses yet.</p>
        ) : (
          <ul className="divide-y divide-line">
            {assessments.map((a) => {
              const timing = one(a.treatment_photos as Embedded<{ timing: "before" | "after" }>)?.timing;
              return (
                <li key={a.id} className="flex flex-wrap items-baseline justify-between gap-3 py-3">
                  <div>
                    <Link href={`/clinic/assessments/${a.id}`} className="font-medium text-action underline-offset-4 hover:underline">
                      Skin analysis {a.assessment_number}
                    </Link>
                    <p className="text-sm text-muted">
                      {formatDate(a.assessed_at)} · age {a.age_at_assessment}
                      {timing ? ` · ${TIMING_LABEL[timing].toLowerCase()} (clinic photo)` : " · taken by the client"}
                    </p>
                  </div>
                  {a.is_demo && <span className="rounded-full bg-[#fff6e5] px-3 py-1 text-sm text-demo">DEMO DATA</span>}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}

export default function ClientRecordPage(props: PageProps<"/clinic/customers/[id]">) {
  return (
    <Suspense fallback={<p className="text-muted">Loading the record…</p>}>
      <ClientRecord params={props.params} />
    </Suspense>
  );
}
