import React, { useEffect, useRef } from 'react';
import { getAudioContext } from '../lib/sounds';

const CONFETTI_COLORS = ['#0866f5', '#5cb8fa', '#fbbf24', '#34d399', '#f472b6', '#ffffff'];

export interface FloatingReaction {
  id: string;
  senderName: string;
  emoji: string;
  /** Posición horizontal, en % del ancho del escenario. */
  x: number;
}

export const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Mide la voz real de una pista y la publica como `--voice` (0 a 1) en el recuadro que la contiene.
 * Escribe en el DOM directamente: volver a pintar la sala diez veces por segundo la haría lenta.
 */
export function VoiceActivity({ track, enabled }: { track: MediaStreamTrack | null; enabled: boolean }) {
  const ref = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    const tile = ref.current?.parentElement;
    if (!tile || !track || !enabled) return;
    const audio = getAudioContext();
    if (!audio) return;
    let source: MediaStreamAudioSourceNode;
    try {
      source = audio.createMediaStreamSource(new MediaStream([track]));
    } catch {
      return;
    }
    const analyser = audio.createAnalyser();
    analyser.fftSize = 512;
    source.connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    let level = 0;
    const timer = window.setInterval(() => {
      analyser.getFloatTimeDomainData(samples);
      let sum = 0;
      for (const s of samples) sum += s * s;
      const rms = Math.sqrt(sum / samples.length);
      // Por debajo de 0.012 es ruido de fondo. Sube rápido y baja despacio para no parpadear.
      const target = rms < 0.012 ? 0 : Math.min(1, 0.35 + rms * 5);
      const next = target > level ? target : level * 0.72;
      const value = next < 0.05 ? 0 : next;
      if (value !== level) tile.style.setProperty('--voice', value.toFixed(2));
      level = value;
    }, 90);
    return () => {
      window.clearInterval(timer);
      source.disconnect();
      tile.style.removeProperty('--voice');
    };
  }, [track, enabled]);

  return <span ref={ref} aria-hidden="true" className="voice-ring" />;
}

export function ReactionsLayer({ reactions }: { reactions: FloatingReaction[] }) {
  return (
    <div aria-hidden="true" className="absolute inset-0 overflow-hidden pointer-events-none z-20">
      {reactions.map((r) => (
        <div key={r.id} className="reaction-float" style={{ left: `${r.x}%` }}>
          <span className="reaction-emoji">{r.emoji}</span>
          <span className="max-w-28 truncate px-2 py-0.5 rounded-full bg-slate-900/80 text-white text-[11px] font-semibold">
            {r.senderName}
          </span>
        </div>
      ))}
    </div>
  );
}

/** Lluvia de confeti. Cada cambio de `burst` lanza una; al terminar no consume nada. */
export function Confetti({ burst }: { burst: number }) {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    const g = canvas?.getContext('2d');
    if (!burst || !canvas || !g || prefersReducedMotion()) return;
    const w = (canvas.width = canvas.clientWidth);
    const h = (canvas.height = canvas.clientHeight);
    const pieces = Array.from({ length: 130 }, (_, i) => {
      const fromLeft = i % 2 === 0;
      return {
        x: fromLeft ? 0 : w,
        y: h * 0.75,
        vx: (fromLeft ? 1 : -1) * w * (0.15 + Math.random() * 0.6),
        vy: -h * (0.7 + Math.random() * 0.9),
        size: 5 + Math.random() * 6,
        angle: Math.random() * 6,
        spin: (Math.random() - 0.5) * 14,
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
      };
    });
    const total = 2800;
    const began = performance.now();
    let last = began;
    let frame = requestAnimationFrame(function draw(now) {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const age = now - began;
      g.clearRect(0, 0, w, h);
      if (age > total) return;
      g.globalAlpha = Math.min(1, (total - age) / 700);
      for (const p of pieces) {
        p.vy += h * 1.5 * dt;
        p.vx *= 1 - 0.9 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.angle += p.spin * dt;
        g.save();
        g.translate(p.x, p.y);
        g.rotate(p.angle);
        g.scale(1, Math.cos(p.angle * 1.7));
        g.fillStyle = p.color;
        g.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.66);
        g.restore();
      }
      frame = requestAnimationFrame(draw);
    });
    return () => {
      cancelAnimationFrame(frame);
      g.clearRect(0, 0, w, h);
    };
  }, [burst]);

  return <canvas ref={ref} aria-hidden="true" className="absolute inset-0 w-full h-full pointer-events-none z-20" />;
}
