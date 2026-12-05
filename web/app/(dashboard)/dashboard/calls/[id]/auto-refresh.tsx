'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

// A call's totals are written when it ends, a few seconds after the caller hangs up. While the
// page says "in progress", look again every 3 seconds, for at most a minute.
export function AutoRefresh() {
  const router = useRouter();
  useEffect(() => {
    let n = 0;
    const id = setInterval(() => {
      n += 1;
      if (n > 20) {
        clearInterval(id);
        return;
      }
      router.refresh();
    }, 3000);
    return () => clearInterval(id);
  }, [router]);
  return null;
}
