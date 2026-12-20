import Link from "next/link";

/**
 * A plain search box that reloads the page with ?q=… (works without JavaScript).
 * `action` may end with #section so the page opens at the results.
 */
export function SearchForm({
  q,
  label,
  placeholder,
  action,
  clearHref,
}: {
  q: string;
  label: string;
  placeholder: string;
  action: string;
  clearHref: string;
}) {
  return (
    <form
      role="search"
      action={action}
      className="flex flex-col gap-3 sm:flex-row sm:items-center"
    >
      <label htmlFor="q" className="sr-only">
        {label}
      </label>
      <input
        id="q"
        name="q"
        type="search"
        defaultValue={q}
        placeholder={placeholder}
        autoComplete="off"
        enterKeyHint="search"
        className="block min-h-12 w-full rounded-[var(--radius-sm)] border border-control bg-white px-4 text-base sm:max-w-md"
      />
      <div className="flex items-center gap-4">
        <button
          type="submit"
          className="inline-flex min-h-12 items-center justify-center rounded-full border border-control px-6 text-[13px] font-medium uppercase tracking-[0.12em] hover:border-ink"
        >
          Search
        </button>
        {q && (
          <Link
            href={clearHref}
            className="text-sm text-action underline-offset-4 hover:underline"
          >
            Clear search
          </Link>
        )}
      </div>
    </form>
  );
}
