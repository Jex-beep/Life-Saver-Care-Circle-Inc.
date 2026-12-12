/**
 * Stacks a public page's sections top to bottom as one normal scrolling page.
 *
 * Sections take their content's height and are separated by one consistent
 * gap with a thin divider line (pages.css; phones are tuned in mobile.css).
 *
 * pages: [{ id, label, content, scroll?: true }]
 *   scroll — marks long, top-aligned content (forms and lists); kept as the
 *            `pager-page-scroll` class for section-specific styling.
 */
export default function Pager({ pages }) {
  if (pages.length === 0) return null

  return (
    <div className="pager">
      <div className="pager-track">
        {pages.map((p) => (
          <section
            key={p.id}
            id={`section-${p.id}`}
            aria-label={p.label}
            className={p.scroll ? 'pager-page pager-page-scroll' : 'pager-page'}
          >
            <div className="pager-page-inner">{p.content}</div>
          </section>
        ))}
      </div>
    </div>
  )
}
