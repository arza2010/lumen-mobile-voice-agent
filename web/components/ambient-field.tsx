'use client';

import { useEffect, useRef } from 'react';

// A field of ink dots behind the page, like a coverage map. Three things move it:
//  - slow rings sweep across it by themselves, so it is never still;
//  - dots near the pointer swell and lean away from it;
//  - a click or tap sends out a ring, like a ping.
// It sits behind everything (z-index -1, no pointer events) and is decoration only.
// With reduced motion on it is drawn once and never animates. It stops while the tab is hidden.

const GAP = 30; // px between dots
const REACH = 150; // px around the pointer that is affected
const INK = '17,17,17';

type Ring = { x: number; y: number; t0: number; speed: number; life: number; power: number };

export function AmbientField() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let w = 0;
    let h = 0;
    let cols = 0;
    let rows = 0;
    let ox = new Float32Array(0);
    let oy = new Float32Array(0);
    let vx = new Float32Array(0);
    let vy = new Float32Array(0);
    const rings: Ring[] = [];
    const active: number[] = []; // [dot index, boost] pairs for dots that are not at rest
    const pointer = { x: -9999, y: -9999 };
    let raf = 0;
    let nextBeacon = 0;
    let beaconCount = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cols = Math.ceil(w / GAP) + 1;
      rows = Math.ceil(h / GAP) + 1;
      const n = cols * rows;
      ox = new Float32Array(n);
      oy = new Float32Array(n);
      vx = new Float32Array(n);
      vy = new Float32Array(n);
      if (motion.matches) draw(performance.now(), 0);
    };

    // Where the slow rings start from: three fixed points, used in turn.
    const beacon = () => {
      const spots = [
        [0.9, 0.12],
        [0.08, 0.7],
        [0.55, 1.05],
      ];
      const [fx, fy] = spots[beaconCount % spots.length];
      beaconCount += 1;
      rings.push({
        x: w * fx,
        y: h * fy,
        t0: performance.now(),
        speed: 260,
        life: 6000,
        power: 0.5,
      });
    };

    const ping = (x: number, y: number) => {
      rings.push({ x, y, t0: performance.now(), speed: 420, life: 2200, power: 1 });
      if (rings.length > 14) rings.shift();
    };

    let last = performance.now();
    const draw = (now: number, dt: number) => {
      ctx.clearRect(0, 0, w, h);
      for (let k = rings.length - 1; k >= 0; k -= 1) {
        if (now - rings[k].t0 > rings[k].life) rings.splice(k, 1);
      }

      // Pings get a thin ring line, so the click is visible even where dots are sparse.
      ctx.lineWidth = 1.5;
      for (const r of rings) {
        if (r.power < 1) continue;
        const age = Math.max(0, now - r.t0);
        const fade = 1 - age / r.life;
        ctx.strokeStyle = `rgba(${INK},${(0.35 * fade).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(r.x, r.y, (age / 1000) * r.speed, 0, Math.PI * 2);
        ctx.stroke();
      }

      const spring = dt > 0;
      // Dots at rest are the vast majority: draw them as one path with one fill.
      ctx.fillStyle = `rgba(${INK},0.26)`;
      ctx.beginPath();
      for (let c = 0; c < cols; c += 1) {
        for (let rw = 0; rw < rows; rw += 1) {
          const i = c * rows + rw;
          const bx = c * GAP;
          const by = rw * GAP;
          let push = 0; // pushes away from a source, in px
          let boost = 0; // 0..1, makes the dot bigger and darker
          let dirX = 0;
          let dirY = 0;

          const dx = bx - pointer.x;
          const dy = by - pointer.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < REACH * REACH) {
            const d = Math.sqrt(d2) || 1;
            const f = (1 - d / REACH) ** 2;
            push += f * 20;
            boost = Math.max(boost, f);
            dirX += (dx / d) * f;
            dirY += (dy / d) * f;
          }

          for (const r of rings) {
            const age = Math.max(0, now - r.t0);
            const radius = (age / 1000) * r.speed;
            const rx = bx - r.x;
            const ry = by - r.y;
            const d = Math.sqrt(rx * rx + ry * ry) || 1;
            const band = 46;
            const off = Math.abs(d - radius);
            if (off < band) {
              const fade = (1 - age / r.life) * r.power;
              const f = (1 - off / band) * fade;
              push += f * 12;
              boost = Math.max(boost, f * 0.9);
              dirX += (rx / d) * f;
              dirY += (ry / d) * f;
            }
          }

          if (spring) {
            const m = Math.hypot(dirX, dirY) || 1;
            const tx = (dirX / m) * push;
            const ty = (dirY / m) * push;
            vx[i] += (tx - ox[i]) * 0.14;
            vy[i] += (ty - oy[i]) * 0.14;
            vx[i] *= 0.78;
            vy[i] *= 0.78;
            ox[i] += vx[i];
            oy[i] += vy[i];
          }

          if (boost < 0.02 && Math.abs(ox[i]) + Math.abs(oy[i]) < 0.1) {
            ctx.moveTo(bx + 1.4, by);
            ctx.arc(bx, by, 1.4, 0, Math.PI * 2);
          } else {
            active.push(i, boost);
          }
        }
      }
      ctx.fill();

      // The few dots that are moving or lit are drawn one by one, with their own size and shade.
      for (let k = 0; k < active.length; k += 2) {
        const i = active[k];
        const boost = active[k + 1];
        const c = Math.floor(i / rows);
        const rw = i % rows;
        ctx.fillStyle = `rgba(${INK},${(0.26 + boost * 0.5).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(c * GAP + ox[i], rw * GAP + oy[i], 1.4 + boost * 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
      active.length = 0;
    };

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (now >= nextBeacon) {
        beacon();
        nextBeacon = now + 4200;
      }
      draw(now, dt);
      raf = requestAnimationFrame(frame);
    };

    const start = () => {
      cancelAnimationFrame(raf);
      if (motion.matches || document.hidden) return;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      pointer.x = e.clientX;
      pointer.y = e.clientY;
    };
    const onLeave = () => {
      pointer.x = -9999;
      pointer.y = -9999;
    };
    const onDown = (e: PointerEvent) => {
      if (!motion.matches) ping(e.clientX, e.clientY);
    };
    const onMotionChange = () => {
      if (motion.matches) {
        cancelAnimationFrame(raf);
        rings.length = 0;
        ox.fill(0);
        oy.fill(0);
        draw(performance.now(), 0);
      } else start();
    };

    resize();
    start();
    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerdown', onDown, { passive: true });
    document.addEventListener('pointerleave', onLeave);
    document.addEventListener('visibilitychange', start);
    motion.addEventListener('change', onMotionChange);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', onDown);
      document.removeEventListener('pointerleave', onLeave);
      document.removeEventListener('visibilitychange', start);
      motion.removeEventListener('change', onMotionChange);
    };
  }, []);

  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      style={{
        position: 'fixed',
        inset: 0,
        width: '100%',
        height: '100%',
        zIndex: -1,
        pointerEvents: 'none',
      }}
    />
  );
}
