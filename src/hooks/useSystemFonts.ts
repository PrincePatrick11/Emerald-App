import { useEffect, useState } from 'react';
import { loadSystemFonts } from '../lib/systemFonts';

/** The family names of the installed fonts (`lib/systemFonts.ts`); `null` while they are being read. */
export function useSystemFonts(): string[] | null {
  const [names, setNames] = useState<string[] | null>(null);
  useEffect(() => {
    let live = true;
    void loadSystemFonts().then((list) => { if (live) setNames(list); });
    return () => { live = false; };
  }, []);
  return names;
}
