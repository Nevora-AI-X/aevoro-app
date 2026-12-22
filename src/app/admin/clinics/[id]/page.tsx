import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Card, Eyebrow, PageTitle } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { formatDate, formatDateTime } from "@/lib/format";
import { COUNTRIES, labelFor } from "@/lib/options";
import { createClient } from "@/lib/supabase/server";
import { cancelInvite, setClinicActive, setProfessionalActive } from "../../actions";
import { ConfirmButton } from "../../confirm-button";
import { InviteProfessional } from "../../invite-forms";
import { AccessStatus, count, type ClinicRow } from "../../status";

export const metadata: Metadata = { title: "Clinic access" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

type Person = { id: string; full_name: string; email: string; active: boolean; created_at: string; last_sign_in_at: string | null };
type Invite = { id: string; full_name: string; email: string; expires_at: string; expired: boolean };

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="mt-0.5">{value}</dd>
    </div>
  );
}

async function ClinicAccess({ params }: { params: PageProps<"/admin/clinics/[id]">["params"] }) {
  const [, { id }] = await Promise.all([requireAdmin(), params]);
  if (!UUID.test(id)) notFound();
  const supabase = await createClient();
  const [clinics, peopleResult, invitesResult] = await Promise.all([
    supabase.rpc("admin_clinics", { p_clinic: id }),
    supabase.rpc("admin_clinic_people", { p_clinic: id }),
    supabase.rpc("admin_clinic_invites", { p_clinic: id }),
  ]);
  const failed = clinics.error ?? peopleResult.error ?? invitesResult.error;
  if (failed) throw new Error(`Clinic access could not be loaded: ${failed.message}`);
  const clinic = (clinics.data as ClinicRow[])[0];
  if (!clinic) notFound();
  const people = peopleResult.data as Person[];
  const invites = invitesResult.data as Invite[];

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <Eyebrow>Clinic access</Eyebrow>
        <PageTitle>{clinic.name}</PageTitle>
        <AccessStatus on={clinic.active} />
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-6">
          <Card className="space-y-4">
            <h2 className="font-display text-2xl font-light">Professionals</h2>
            {people.length === 0 && invites.length === 0 && <p className="text-muted">Nobody has access yet. Make a set-up link for the first person.</p>}
            <ul className="divide-y divide-line">
              {people.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
                  <div className="min-w-0">
                    <p className="font-medium">{p.full_name}</p>
                    <p className="break-all text-sm text-muted">{p.email}</p>
                    <p className="text-sm text-muted">
                      {p.active ? "" : "Access off · "}
                      {p.last_sign_in_at ? `Last signed in ${formatDateTime(p.last_sign_in_at)}` : "Not signed in yet"}
                    </p>
                  </div>
                  {p.active ? (
                    <ConfirmButton
                      key="off"
                      label="Switch off"
                      question={`${p.full_name} will lose access at once. Others at the clinic keep theirs.`}
                      confirmLabel="Switch off"
                      variant="danger"
                      action={setProfessionalActive.bind(null, p.id, false)}
                    />
                  ) : (
                    <ConfirmButton
                      key="on"
                      label="Switch on"
                      question={`${p.full_name} will be able to open this clinic's client records again.`}
                      confirmLabel="Switch on"
                      action={setProfessionalActive.bind(null, p.id, true)}
                    />
                  )}
                </li>
              ))}
              {invites.map((i) => (
                <li key={i.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
                  <div className="min-w-0">
                    <p className="font-medium">{i.full_name}</p>
                    <p className="break-all text-sm text-muted">{i.email}</p>
                    <p className="text-sm text-muted">
                      {i.expired ? "Set-up link expired" : `Set-up link not used yet, valid until ${formatDateTime(i.expires_at)}`}
                    </p>
                  </div>
                  <ConfirmButton
                    label="Cancel link"
                    question={`The set-up link for ${i.full_name} will stop working.`}
                    confirmLabel="Cancel link"
                    action={cancelInvite.bind(null, i.id)}
                  />
                </li>
              ))}
            </ul>
          </Card>

          <Card className="space-y-5">
            <h2 className="font-display text-2xl font-light">Invite a professional</h2>
            {clinic.active ? (
              <>
                <p className="text-sm text-muted">
                  If someone lost their link or it expired, enter the same email again. The new link replaces the old one.
                </p>
                <InviteProfessional clinicId={clinic.id} clinicName={clinic.name} />
              </>
            ) : (
              <p className="text-muted">Switch the clinic on before inviting someone.</p>
            )}
          </Card>
        </div>

        <div className="space-y-6">
          <Card className="space-y-4">
            <h2 className="font-display text-2xl font-light">Details</h2>
            <dl className="space-y-3">
              <Info label="Clinic code for clients" value={clinic.code ?? "None"} />
              <Info label="Country" value={labelFor(COUNTRIES, clinic.country)} />
              <Info label="Purchase reference" value={clinic.purchase_reference ?? "Not given"} />
              <Info label="Added" value={formatDate(clinic.created_at)} />
              <Info label="Linked clients" value={count(clinic.clients, "client")} />
            </dl>
          </Card>
          <Card className="space-y-4">
            <h2 className="font-display text-2xl font-light">Clinic access</h2>
            {clinic.active ? (
              <>
                <p className="text-sm text-muted">
                  Switching off stops everyone at this clinic at once. No records are deleted, and clients keep their own.
                </p>
                <ConfirmButton
                  key="off"
                  label="Switch off clinic"
                  question={`Everyone at ${clinic.name} will lose access at once, even if they are signed in now.`}
                  confirmLabel="Yes, switch off"
                  variant="danger"
                  action={setClinicActive.bind(null, clinic.id, false)}
                />
              </>
            ) : (
              <>
                <p className="text-sm text-muted">Nobody at this clinic can open client records, and clients can&apos;t link to it.</p>
                <ConfirmButton
                  key="on"
                  label="Switch on clinic"
                  question={`${clinic.name} will get back its access and the clients who still share with it.`}
                  confirmLabel="Yes, switch on"
                  action={setClinicActive.bind(null, clinic.id, true)}
                />
              </>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}

export default function AdminClinicPage(props: PageProps<"/admin/clinics/[id]">) {
  return (
    <div className="flex flex-col gap-6">
      <Link href="/admin" className="self-start text-sm text-muted underline-offset-4 hover:text-ink hover:underline">
        ← All clinics
      </Link>
      <Suspense fallback={<p className="text-muted">Loading clinic…</p>}>
        <ClinicAccess params={props.params} />
      </Suspense>
    </div>
  );
}
