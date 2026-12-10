// Small shared pieces. Anything used by more than one panel lives here.

/**
 * The mark: a page corner and a small cell grid, sharing one outline. Flat,
 * monochrome, and legible at 16px — it inherits `currentColor` rather than
 * carrying its own palette, so it never fights the interface it sits in.
 */
export function Logo({ className = 'brand__mark' }) {
  return (
    <svg className={className} viewBox="0 0 16 16" role="img" aria-label="File Alchemy">
      <path
        d="M2.5 1.5h6l3 3v3"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M2.5 1.5v11a2 2 0 0 0 2 2h1.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <rect x="8.4" y="8.4" width="2.6" height="2.6" rx="0.5" fill="currentColor" />
      <rect x="11.9" y="8.4" width="2.6" height="2.6" rx="0.5" fill="currentColor" opacity="0.45" />
      <rect x="8.4" y="11.9" width="2.6" height="2.6" rx="0.5" fill="currentColor" opacity="0.45" />
      <rect x="11.9" y="11.9" width="2.6" height="2.6" rx="0.5" fill="currentColor" />
    </svg>
  );
}

/** Key/value rows. Entries of `null`/`undefined` are skipped. */
export function DataList({ items }) {
  return (
    <dl className="datalist">
      {items.filter(Boolean).map(({ key, value, title }) => (
        <div className="datalist__row" key={key}>
          <dt className="datalist__key">{key}</dt>
          <dd className="datalist__value" title={title}>
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * Status message. Carried by a left rule and a coloured label rather than a
 * filled panel — a full-bleed block for every outcome would make success and
 * failure equally loud.
 *
 * `detail` is available but collapsed: a stack trace is useful in a bug report
 * and noise the rest of the time.
 */
export function Notice({ status = 'ERROR', title, children, detail, role }) {
  return (
    <div className="notice" data-status={status} role={role}>
      <p className="notice__title">{title}</p>
      {children ? <p className="notice__body">{children}</p> : null}
      {detail ? (
        <details className="details" style={{ marginTop: 'var(--space-2)' }}>
          <summary>Technical detail</summary>
          <pre>{detail}</pre>
        </details>
      ) : null}
    </div>
  );
}
