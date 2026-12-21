import { useEffect, useState } from 'react';

const QUERY = '(max-width: 1239px)';

function read(): MediaQueryList | null {
  return typeof window.matchMedia === 'function' ? window.matchMedia(QUERY) : null;
}

export function useStacked(): boolean {
  const [stacked, setStacked] = useState(() => read()?.matches ?? false);
  useEffect(() => {
    const query = read();
    if (!query) return;
    const update = () => setStacked(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return stacked;
}
