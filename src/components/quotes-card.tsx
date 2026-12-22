import Link from "next/link";
import { createQuote } from "@/app/clinic/quotes/actions";
import { Button, Card } from "@/components/ui";
import { formatDate } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

const money = (n: number | string | null) => (n === null ? "-" : `MYR ${Number(n).toFixed(2)}`);
const STATUS: Record<string, string> = { draft: "Draft", issued: "Issued", accepted: "Accepted", declined: "Declined", expired: "Expired", withdrawn: "Withdrawn" };

/**
 * Quotations for one client. Staff see all of them and can start a new one; the client sees only
 * issued ones (row-level security hides drafts), with their items.
 */
export async function QuotesCard({ customerId, staff }: { customerId: string; staff: boolean }) {
  const supabase = await createClient();
  const { data: quotes } = await supabase
    .from("quotations")
    .select("id, quote_number, version, status, total, valid_until, issued_at, notes, quotation_items(description, quantity, unit_price, line_no)")
    .eq("customer_id", customerId)
    .order("created_at", { ascending: false });
  if (!staff && !quotes?.length) return null;
  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="font-display text-2xl font-light">{staff ? "Quotations" : "Your quotations"}</h2>
        {staff && (
          <form action={createQuote}>
            <input type="hidden" name="customer_id" value={customerId} />
            <Button type="submit" variant="secondary">
              New quotation
            </Button>
          </form>
        )}
      </div>
      {quotes?.length ? (
        <ul className="divide-y divide-line">
          {quotes.map((q) => (
            <li key={q.id} className="space-y-2 py-3 text-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                {staff ? (
                  <Link href={`/clinic/quotes/${q.id}`} className="data text-action underline-offset-4 hover:underline">
                    {q.quote_number} v{q.version}
                  </Link>
                ) : (
                  <span className="data">{q.quote_number}</span>
                )}
                <span>{STATUS[q.status]}</span>
                <span className="data">{money(q.total)}</span>
              </div>
              {!staff && (
                <>
                  <ul className="text-muted">
                    {[...(q.quotation_items ?? [])].sort((a, b) => a.line_no - b.line_no).map((i) => (
                      <li key={i.line_no}>
                        {i.description} × {Number(i.quantity)} · {money(i.unit_price)}
                      </li>
                    ))}
                  </ul>
                  {q.notes && <p>{q.notes}</p>}
                  {q.valid_until && <p className="text-muted">Valid until {formatDate(q.valid_until)}. Prepared by your skin professional after your consultation.</p>}
                </>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">No quotations yet.</p>
      )}
    </Card>
  );
}
