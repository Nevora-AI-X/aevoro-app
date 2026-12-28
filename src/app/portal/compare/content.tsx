"use client";

import { ComparePicker } from "@/components/compare-page";
import { requireCustomer } from "@/lib/auth";
import { live } from "@/components/live";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const pick = (v: string | string[] | undefined) => (typeof v === "string" && UUID.test(v) ? v : undefined);

export const CustomerCompare = live(async (query) => {
  const { customer } = await requireCustomer();
  return (
    <ComparePicker
      customerId={customer.id}
      a={pick(query.a)}
      b={pick(query.b)}
      formAction="/portal/compare"
      hrefFor={(x) => `/portal/assessments?id=${x}`}
    />
  );
}, "Loading…");
