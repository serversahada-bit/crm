import type { DocBlock } from '@/lib/docx';

/** Pratinjau isi dokumen Word di halaman (blok yang sama dengan file .docx). */
export function DocPreview({ blocks }: { blocks: DocBlock[] }) {
  return (
    <article className="doc-preview">
      {blocks.map((b, i) => {
        switch (b.kind) {
          case 'title':
            return <h2 key={i}>{b.text}</h2>;
          case 'subtitle':
            return (
              <p key={i} className="doc-subtitle">
                {b.text}
              </p>
            );
          case 'heading':
            return <h3 key={i}>{b.text}</h3>;
          case 'para':
            return (
              <p key={i} className={b.muted ? 'muted-small' : undefined} style={{ fontWeight: b.bold ? 700 : undefined, fontStyle: b.italic ? 'italic' : undefined }}>
                {b.text}
              </p>
            );
          case 'bullets':
            return (
              <ul key={i}>
                {b.items.map((t, j) => (
                  <li key={j}>{t}</li>
                ))}
              </ul>
            );
          case 'table':
            return (
              <div key={i} className="table-wrapper">
                <table className="data-table compact doc-table">
                  <thead>
                    <tr>
                      {b.header.map((h, j) => (
                        <th key={j} className={b.align?.[j] === 'right' ? 'num' : undefined}>
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {b.rows.map((r, j) => (
                      <tr key={j} className={b.total && j === b.rows.length - 1 ? 'doc-total' : undefined}>
                        {r.map((c, k) => (
                          <td key={k} className={b.align?.[k] === 'right' ? 'num nowrap' : undefined}>
                            {c}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
        }
      })}
    </article>
  );
}
