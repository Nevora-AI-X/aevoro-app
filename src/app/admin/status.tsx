/** Whether a clinic or professional has access, in words as well as colour. */
export function AccessStatus({ on }: { on: boolean }) {
  return (
    <span className={`rounded-full border px-2.5 py-1 text-xs font-medium ${on ? "border-success/40 text-success" : "border-error/40 text-error"}`}>
      {on ? "Access on" : "Access off"}
    </span>
  );
}

export const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export type ClinicRow = {
  id: string;
  name: string;
  country: string;
  code: string | null;
  active: boolean;
  purchase_reference: string | null;
  created_at: string;
  professionals: number;
  open_invites: number;
  clients: number;
};
