"use client";

import { redirect } from "next/navigation";
import { requireCustomer } from "@/lib/auth";
import { noticeAccepted } from "@/lib/notice-status";
import { AcceptForm } from "./accept-form";
import { live } from "@/components/live";

export const Accept = live(async () => {
  const { customer } = await requireCustomer();
  if (await noticeAccepted(customer.id)) redirect("/portal/privacy");
  return <AcceptForm />;
}, "Loading…");
