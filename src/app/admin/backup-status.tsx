"use client";

import { Alert } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { formatDateTime } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import { live } from "@/components/live";

/** Says when the last good backup was made, and warns when one is missing. */
export const BackupStatus = live(async () => {
  await requireAdmin();
  const { data, error } = await createClient().rpc("admin_backup_status");
  const status = (data as { last_good: string | null; last_failure: string | null; overdue: boolean }[] | null)?.[0];
  if (error || !status) return <Alert tone="error">We couldn&apos;t check the backups. Please refresh the page.</Alert>;
  if (!status.overdue) return <p className="text-sm text-muted">Last backup: {formatDateTime(status.last_good)}</p>;
  return (
    <Alert tone="error">
      {status.last_good ? `No good backup since ${formatDateTime(status.last_good)}.` : "No backup has been made yet."}
      {status.last_failure && ` The latest attempt failed: ${status.last_failure}`}
    </Alert>
  );
});
