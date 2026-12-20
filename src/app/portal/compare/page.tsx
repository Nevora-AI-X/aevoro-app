import type { Metadata } from "next";
import { Suspense } from "react";
import { ComparePicker } from "@/components/compare-page";
import { Eyebrow, PageTitle } from "@/components/ui";
import { requireCustomer } from "@/lib/auth";

export const metadata: Metadata = { title: "Compare analyses" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const pick = (v: string | string[] | undefined) => (typeof v === "string" && UUID.test(v) ? v : undefined);

async function CustomerCompare({ searchParams }: { searchParams: PageProps<"/portal/compare">["searchParams"] }) {
  const [{ customer }, query] = await Promise.all([requireCustomer(), searchParams]);
  return (
    <ComparePicker
      customerId={customer.id}
      a={pick(query.a)}
      b={pick(query.b)}
      formAction="/portal/compare"
      hrefFor={(x) => `/portal/assessments/${x}`}
    />
  );
}

export default function ComparePage(props: PageProps<"/portal/compare">) {
  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <Eyebrow>Progress</Eyebrow>
        <PageTitle>Compare two analyses</PageTitle>
        <p className="max-w-2xl text-muted">
          See two of your skin analyses side by side, for example before and after a treatment. A change in score is shown
          only when both photos were taken in similar conditions.
        </p>
      </div>
      <Suspense fallback={<p className="text-muted">Loading…</p>}>
        <CustomerCompare searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}
