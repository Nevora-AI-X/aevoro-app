import type { ComponentProps, ReactNode } from "react";

export function Card({ className = "", ...props }: ComponentProps<"div">) {
  return (
    <div
      className={`rounded-[var(--radius-lg)] border border-line bg-raised/90 p-6 shadow-card backdrop-blur sm:p-8 ${className}`}
      {...props}
    />
  );
}

export function Eyebrow({ children }: { children: ReactNode }) {
  return <p className="eyebrow">{children}</p>;
}

export function PageTitle({ children }: { children: ReactNode }) {
  return (
    <h1 className="font-display text-[34px] font-light leading-tight tracking-[-0.01em] sm:text-[44px]">
      {children}
    </h1>
  );
}

const buttonBase =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-6 text-[13px] font-medium uppercase tracking-[0.12em] transition-colors disabled:cursor-not-allowed disabled:opacity-60";

export function Button({
  variant = "primary",
  className = "",
  ...props
}: ComponentProps<"button"> & { variant?: "primary" | "secondary" | "danger" }) {
  const look =
    variant === "primary"
      ? "bg-action text-white shadow-glow hover:bg-action-hover"
      : variant === "danger"
        ? "border border-error text-error hover:bg-error/5"
        : "border border-control text-ink hover:border-ink";
  return <button className={`${buttonBase} ${look} ${className}`} {...props} />;
}

export function ButtonLink({
  variant = "primary",
  className = "",
  ...props
}: ComponentProps<"a"> & { variant?: "primary" | "secondary" }) {
  const look =
    variant === "primary"
      ? "bg-action text-white shadow-glow hover:bg-action-hover"
      : "border border-control text-ink hover:border-ink";
  return <a className={`${buttonBase} ${look} ${className}`} {...props} />;
}

export function FieldError({ errors, id }: { errors?: string[]; id: string }) {
  if (!errors?.length) return null;
  return (
    <p id={id} className="mt-2 text-sm text-error">
      {errors[0]}
    </p>
  );
}

export function Field({
  label,
  name,
  hint,
  errors,
  optional,
  ...props
}: ComponentProps<"input"> & { label: string; name: string; hint?: string; errors?: string[]; optional?: boolean }) {
  const errorId = `${name}-error`;
  const hintId = `${name}-hint`;
  return (
    <div>
      <label htmlFor={name} className="block text-sm font-medium">
        {label}
        {optional && <span className="font-normal text-muted"> (optional)</span>}
      </label>
      {hint && (
        <p id={hintId} className="mt-1 text-sm text-muted">
          {hint}
        </p>
      )}
      <input
        id={name}
        name={name}
        aria-invalid={errors?.length ? true : undefined}
        aria-describedby={[hint ? hintId : "", errors?.length ? errorId : ""].join(" ").trim() || undefined}
        className="mt-2 block min-h-12 w-full rounded-[var(--radius-sm)] border border-control bg-white px-4 text-base text-ink placeholder:text-muted/70 aria-[invalid]:border-error"
        {...props}
      />
      <FieldError errors={errors} id={errorId} />
    </div>
  );
}

export function SelectField({
  label,
  name,
  options,
  errors,
  optional,
  placeholder,
  ...props
}: ComponentProps<"select"> & {
  label: string;
  name: string;
  options: readonly { value: string; label: string }[];
  errors?: string[];
  optional?: boolean;
  placeholder?: string;
}) {
  const errorId = `${name}-error`;
  return (
    <div>
      <label htmlFor={name} className="block text-sm font-medium">
        {label}
        {optional && <span className="font-normal text-muted"> (optional)</span>}
      </label>
      <select
        id={name}
        name={name}
        aria-invalid={errors?.length ? true : undefined}
        aria-describedby={errors?.length ? errorId : undefined}
        className="mt-2 block min-h-12 w-full rounded-[var(--radius-sm)] border border-control bg-white px-4 text-base text-ink aria-[invalid]:border-error"
        {...props}
      >
        <option value="">{placeholder ?? "Choose"}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <FieldError errors={errors} id={errorId} />
    </div>
  );
}

export function TextArea({
  label,
  name,
  hint,
  errors,
  optional,
  ...props
}: ComponentProps<"textarea"> & { label: string; name: string; hint?: string; errors?: string[]; optional?: boolean }) {
  const errorId = `${name}-error`;
  const hintId = `${name}-hint`;
  return (
    <div>
      <label htmlFor={name} className="block text-sm font-medium">
        {label}
        {optional && <span className="font-normal text-muted"> (optional)</span>}
      </label>
      {hint && (
        <p id={hintId} className="mt-1 text-sm text-muted">
          {hint}
        </p>
      )}
      <textarea
        id={name}
        name={name}
        rows={3}
        maxLength={1000}
        aria-invalid={errors?.length ? true : undefined}
        aria-describedby={[hint ? hintId : "", errors?.length ? errorId : ""].join(" ").trim() || undefined}
        className="mt-2 block w-full rounded-[var(--radius-sm)] border border-control bg-white px-4 py-3 text-base text-ink aria-[invalid]:border-error"
        {...props}
      />
      <FieldError errors={errors} id={errorId} />
    </div>
  );
}

export function Alert({ tone = "info", children }: { tone?: "info" | "error" | "success" | "demo"; children: ReactNode }) {
  const look = {
    info: "border-action/30 bg-action/5 text-ink",
    error: "border-error/40 bg-error/5 text-error",
    success: "border-success/40 bg-success/5 text-success",
    demo: "border-demo/40 bg-[#fff6e5] text-demo",
  }[tone];
  return (
    <div role={tone === "error" ? "alert" : "status"} className={`rounded-[var(--radius-sm)] border px-4 py-3 text-sm ${look}`}>
      {children}
    </div>
  );
}
