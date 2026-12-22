import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Button, Card, Eyebrow, PageTitle } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { formatDate } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { addLine, removeLine, setSuitability } from "../actions";
import { IssueForm } from "./issue-form";

export const metadata: Metadata = { title: "Quotation" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const money = (n: number | string | null) => (n === null ? "-" : `MYR ${Number(n).toFixed(2)}`);
const STATUS: Record<string, string> = { draft: "Draft", issued: "Issued", accepted: "Accepted", declined: "Declined", expired: "Expired", withdrawn: "Withdrawn" };

/** Today, and the default validity (30 days), as YYYY-MM-DD. */
function dates() {
  const now = new Date();
  const later = new Date(now);
  later.setDate(now.getDate() + 30);
  return { today: now.toISOString().slice(0, 10), plus30: later.toISOString().slice(0, 10) };
}

async function Quote({ params }: { params: PageProps<"/clinic/quotes/[id]">["params"] }) {
  const [, { id }] = await Promise.all([requireStaff(), params]);
  if (!UUID.test(id)) notFound();
  const supabase = await createClient();
  const { data: q } = await supabase.from("quotations").select("*").eq("id", id).maybeSingle();
  if (!q) notFound();
  const { error: denied } = await supabase.rpc("log_customer_view", { p_customer: q.customer_id, p_page: "quotation" });
  if (denied) notFound();
  const { today, plus30 } = dates();
  const [{ data: lines }, { data: prices }, { data: customer }] = await Promise.all([
    supabase.from("quotation_items").select("*").eq("quotation_id", id).order("line_no"),
    supabase
      .from("price_items")
      .select("id, name, kind, unit_price, currency")
      .eq("active", true)
      .eq("currency", q.currency)
      .lte("valid_from", today)
      .or(`valid_to.is.null,valid_to.gte.${today}`)
      .order("kind")
      .order("name"),
    supabase.from("current_profiles").select("full_name").eq("customer_id", q.customer_id).maybeSingle(),
  ]);
  const draft = q.status === "draft";
  const subtotal = (lines ?? []).reduce((n, l) => n + Number(l.quantity) * Number(l.unit_price ?? 0), 0);

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <Eyebrow>
          {q.quote_number} · version {q.version} · {STATUS[q.status]}
        </Eyebrow>
        <PageTitle>Quotation for {customer?.full_name ?? "the client"}</PageTitle>
        <Link href={`/clinic/customers/${q.customer_id}`} className="text-sm text-action underline-offset-4 hover:underline">
          Back to the client record
        </Link>
      </div>

      <Card className="space-y-4">
        <h2 className="font-display text-2xl font-light">Items</h2>
        {lines?.length ? (
          <table className="w-full text-sm">
            <thead className="text-left text-muted">
              <tr>
                <th className="py-2">Item</th>
                <th>Qty</th>
                <th>Price</th>
                <th>Suits this client</th>
                {draft && <th className="sr-only">Remove</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {lines.map((l) => (
                <tr key={l.id}>
                  <td className="py-2">{l.description}</td>
                  <td>{Number(l.quantity)}</td>
                  <td className="data">{money(l.unit_price)}</td>
                  <td>
                    {draft ? (
                      <form action={setSuitability}>
                        <input type="hidden" name="line_id" value={l.id} />
                        <input type="hidden" name="confirmed" value={String(!l.suitability_confirmed)} />
                        <button type="submit" className="text-action underline-offset-4 hover:underline" aria-label={`${l.suitability_confirmed ? "Unconfirm" : "Confirm"} ${l.description}`}>
                          {l.suitability_confirmed ? "Confirmed" : "Confirm"}
                        </button>
                      </form>
                    ) : l.suitability_confirmed ? (
                      "Confirmed"
                    ) : (
                      "-"
                    )}
                  </td>
                  {draft && (
                    <td className="text-right">
                      <form action={removeLine}>
                        <input type="hidden" name="line_id" value={l.id} />
                        <button type="submit" className="text-sm text-muted hover:text-error" aria-label={`Remove ${l.description}`}>
                          Remove
                        </button>
                      </form>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-muted">No items yet.</p>
        )}
        <dl className="space-y-1 text-sm">
          <div className="flex justify-between">
            <dt>Subtotal</dt>
            <dd className="data">{money(q.subtotal ?? subtotal)}</dd>
          </div>
          {!draft && (
            <>
              <div className="flex justify-between">
                <dt>Discount</dt>
                <dd className="data">{money(q.discount)}</dd>
              </div>
              <div className="flex justify-between font-medium">
                <dt>Total</dt>
                <dd className="data">{money(q.total)}</dd>
              </div>
              <p className="text-muted">
                Issued {formatDate(q.issued_at)}, valid until {formatDate(q.valid_until)}.
              </p>
            </>
          )}
        </dl>
        {draft && (
          <form action={addLine} className="flex flex-wrap items-end gap-3 border-t border-line pt-4">
            <input type="hidden" name="quotation_id" value={q.id} />
            <label className="min-w-0 flex-1 space-y-1 text-sm">
              <span className="font-medium">Add from the price list</span>
              <select name="price_item_id" required className="min-h-11 w-full rounded-[var(--radius-md)] border border-control bg-white px-3">
                {(prices ?? []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} · {money(p.unit_price)}
                  </option>
                ))}
              </select>
            </label>
            <label className="w-20 space-y-1 text-sm">
              <span className="font-medium">Qty</span>
              <input name="quantity" type="number" min="1" max="100" defaultValue={1} className="min-h-11 w-full rounded-[var(--radius-md)] border border-control bg-white px-3" />
            </label>
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input type="checkbox" name="suitability_confirmed" className="size-5 accent-[#0B66D0]" />
              Suits this client
            </label>
            <Button type="submit" variant="secondary" disabled={!prices?.length}>
              Add item
            </Button>
            {!prices?.length && <p className="w-full text-sm text-muted">The clinic price list is empty. An AEVORO administrator adds prices.</p>}
          </form>
        )}
      </Card>

      {draft && (
        <Card className="space-y-4">
          <h2 className="font-display text-2xl font-light">Issue to the client</h2>
          <p className="text-sm text-muted">
            Confirm that every item suits this client after your consultation. Prices come from the price list and can&apos;t be typed in.
          </p>
          <IssueForm quoteId={q.id} discount={Number(q.discount)} validUntil={q.valid_until ?? plus30} notes={q.notes ?? ""} />
        </Card>
      )}
    </div>
  );
}

export default function QuotePage(props: PageProps<"/clinic/quotes/[id]">) {
  return (
    <Suspense fallback={<p className="text-muted">Loading the quotation…</p>}>
      <Quote params={props.params} />
    </Suspense>
  );
}
