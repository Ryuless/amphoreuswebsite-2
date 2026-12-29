import { ChevronLeft, ChevronRight } from 'lucide-react';

function buildPageTokens(currentPage, totalPages) {
  if (totalPages <= 9) {
    return Array.from({ length: totalPages }, (_, idx) => idx + 1);
  }
  const tokens = [1];
  const left = Math.max(2, currentPage - 1);
  const right = Math.min(totalPages - 1, currentPage + 1);

  if (left > 2) tokens.push('ellipsis-left');
  for (let p = left; p <= right; p += 1) tokens.push(p);
  if (right < totalPages - 1) tokens.push('ellipsis-right');
  tokens.push(totalPages);
  return tokens;
}

/**
 * Architectural capsule pagination strip splitting user ledgers every N rows.
 */
export default function PaginationBar({
  page,
  totalItems,
  pageSize = 10,
  itemLabel = 'user',
  onPageChange,
}) {
  if (!totalItems) return null;

  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const startIdx = (safePage - 1) * pageSize;
  const startNum = String(startIdx + 1).padStart(2, '0');
  const endNum = String(Math.min(totalItems, startIdx + pageSize)).padStart(2, '0');
  const tokens = buildPageTokens(safePage, totalPages);

  return (
    <div className="ledger-pagination">
      <span className="mono ledger-pagination-meta">
        Menampilkan {startNum} s.d. {endNum} dari {totalItems} {itemLabel} (Halaman {safePage} / {totalPages})
      </span>

      {totalPages > 1 && (
        <nav className="ledger-pagination-dock" aria-label="Pagination">
          <button
            type="button"
            className="ledger-page-btn"
            disabled={safePage <= 1}
            onClick={() => onPageChange(safePage - 1)}
            aria-label="Halaman sebelumnya"
          >
            <ChevronLeft size={14} />
          </button>

          {tokens.map((tok) =>
            typeof tok === 'number' ? (
              <button
                key={tok}
                type="button"
                className={`ledger-page-btn mono ${tok === safePage ? 'is-active' : ''}`}
                aria-current={tok === safePage ? 'page' : undefined}
                onClick={() => onPageChange(tok)}
              >
                {tok}
              </button>
            ) : (
              <span key={tok} className="ledger-page-gap mono" aria-hidden="true">
                ...
              </span>
            )
          )}

          <button
            type="button"
            className="ledger-page-btn"
            disabled={safePage >= totalPages}
            onClick={() => onPageChange(safePage + 1)}
            aria-label="Halaman berikutnya"
          >
            <ChevronRight size={14} />
          </button>
        </nav>
      )}
    </div>
  );
}
