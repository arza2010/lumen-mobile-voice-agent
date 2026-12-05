'use client';

import { useEffect, useRef, useState } from 'react';

// A number that counts up once, the first time it scrolls into view. The real value is what the
// server sends and what a screen reader reads; the count-up is only for the eye. With reduced
// motion on, it never moves.
export function CountUp({
  to,
  decimals = 0,
  prefix = '',
  suffix = '',
  ms = 900,
}: {
  to: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  ms?: number;
}) {
  const [value, setValue] = useState(to);
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const el = ref.current;
    if (!el) return;
    let raf = 0;
    setValue(0);
    const run = () => {
      const t0 = performance.now();
      const tick = (t: number) => {
        const p = Math.min(1, (t - t0) / ms);
        setValue(to * (1 - Math.pow(1 - p, 3)));
        if (p < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    };
    const seen = new IntersectionObserver((entries) => {
      if (entries[0]?.isIntersecting) {
        seen.disconnect();
        run();
      }
    });
    seen.observe(el);
    return () => {
      seen.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [to, ms]);

  const fmt = (v: number) =>
    v.toLocaleString('en-IN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  return (
    <span ref={ref}>
      <span aria-hidden="true">
        {prefix}
        {fmt(value)}
        {suffix}
      </span>
      <span className="m-sr">
        {prefix}
        {fmt(to)}
        {suffix}
      </span>
    </span>
  );
}
