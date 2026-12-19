import { useEffect, useMemo, useState } from 'react';

// Read only the visible ranking. Keep the previous snapshot during updates so
// a new qualification never unmounts the list or resets its scroll position.
export function useHistory(page, db, catalog, revision) {
  const active = page === 'Recently Played' || page === 'Most Played';
  // Reopening after a clear must not flash a previously mounted list.
  const visit = useMemo(() => ({ page }), [page]);
  const [result, setResult] = useState(null);
  useEffect(() => {
    if (!active) return;
    let live = true;
    db.history(page === 'Recently Played').then(rows => {
      if (live) setResult({ visit, rows });
    }).catch(() => {
      if (live) setResult({ visit, error: true });
    });
    return () => { live = false; };
  }, [active, page, db, catalog, revision, visit]);
  return active ? (result?.visit === visit ? result : { loading: true }) : null;
}
