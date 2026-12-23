/**
 * Sonidos de la sala, generados con Web Audio: no hay archivos que descargar.
 * Solo los oye quien está en la pestaña; nunca se mezclan con el micrófono ni con la grabación.
 */
type Tone = { f: number; at: number; dur: number; gain?: number; type?: OscillatorType; to?: number };

const TONES = {
  enter: [
    { f: 392, at: 0, dur: 0.5 },
    { f: 523.25, at: 0.09, dur: 0.5 },
    { f: 783.99, at: 0.18, dur: 0.8 },
  ],
  exit: [
    { f: 659.25, at: 0, dur: 0.35 },
    { f: 440, at: 0.1, dur: 0.55 },
  ],
  join: [
    { f: 587.33, at: 0, dur: 0.28, gain: 0.6 },
    { f: 880, at: 0.08, dur: 0.42, gain: 0.6 },
  ],
  leave: [
    { f: 587.33, at: 0, dur: 0.25, gain: 0.45 },
    { f: 440, at: 0.08, dur: 0.35, gain: 0.45 },
  ],
  message: [
    { f: 1046.5, at: 0, dur: 0.12, gain: 0.45 },
    { f: 1318.5, at: 0.06, dur: 0.22, gain: 0.45 },
  ],
  waiting: [
    { f: 659.25, at: 0, dur: 0.45 },
    { f: 523.25, at: 0.18, dur: 0.6 },
    { f: 659.25, at: 0.5, dur: 0.45, gain: 0.8 },
    { f: 523.25, at: 0.68, dur: 0.7, gain: 0.8 },
  ],
  hand: [
    { f: 523.25, at: 0, dur: 0.25 },
    { f: 659.25, at: 0.09, dur: 0.25 },
    { f: 783.99, at: 0.18, dur: 0.5 },
  ],
  poll: [
    { f: 698.46, at: 0, dur: 0.3 },
    { f: 880, at: 0.1, dur: 0.3 },
    { f: 698.46, at: 0.2, dur: 0.5 },
  ],
  share: [
    { f: 440, to: 880, at: 0, dur: 0.28, gain: 0.5 },
    { f: 1174.7, at: 0.2, dur: 0.4, gain: 0.5 },
  ],
  record: [
    { f: 880, at: 0, dur: 0.18 },
    { f: 880, at: 0.26, dur: 0.4 },
  ],
  micOn: [{ f: 520, to: 780, at: 0, dur: 0.12, gain: 0.5 }],
  micOff: [{ f: 620, to: 390, at: 0, dur: 0.13, gain: 0.5 }],
  pop: [{ f: 420, to: 980, at: 0, dur: 0.11, gain: 0.55 }],
  celebrate: [
    { f: 523.25, at: 0, dur: 0.2, type: 'triangle' },
    { f: 659.25, at: 0.1, dur: 0.2, type: 'triangle' },
    { f: 783.99, at: 0.2, dur: 0.2, type: 'triangle' },
    { f: 1046.5, at: 0.3, dur: 0.9, type: 'triangle' },
    { f: 1318.5, at: 0.34, dur: 0.9, gain: 0.5 },
  ],
} satisfies Record<string, Tone[]>;

export type SoundName = keyof typeof TONES | 'applause';

/** Con muchas personas a la vez suena una sola vez, no veinte. */
const MIN_GAP_MS: Partial<Record<SoundName, number>> = {
  join: 1500,
  leave: 1500,
  message: 900,
  pop: 120,
  applause: 1200,
  celebrate: 1800,
};

const STORAGE_KEY = 'odisea-room-sounds';
let prefs = { enabled: true, volume: 0.6 };
try {
  const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
  if (typeof saved.enabled === 'boolean') prefs.enabled = saved.enabled;
  if (typeof saved.volume === 'number') prefs.volume = Math.min(1, Math.max(0, saved.volume));
} catch {
  // Sin almacenamiento (p. ej. dentro de un iframe restringido): valores por defecto.
}

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
const lastPlayed: Partial<Record<SoundName, number>> = {};

export function getSoundPrefs() {
  return prefs;
}

export function setSoundPrefs(next: Partial<typeof prefs>) {
  prefs = { ...prefs, ...next };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Se mantiene solo durante esta visita.
  }
}

/** Contexto de audio único: también lo usan los medidores de voz. */
export function getAudioContext(): AudioContext | null {
  if (typeof AudioContext === 'undefined') return null;
  if (!ctx) {
    ctx = new AudioContext();
    master = ctx.createGain();
    // Quita el brillo metálico de los osciladores y evita saturar si coinciden varios sonidos.
    const soft = ctx.createBiquadFilter();
    soft.type = 'lowpass';
    soft.frequency.value = 5200;
    master.connect(soft).connect(ctx.createDynamicsCompressor()).connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

/** Los sonidos salen por el mismo altavoz que se eligió para la clase. */
export function setSoundOutput(deviceId: string) {
  const audio = getAudioContext() as (AudioContext & { setSinkId?: (id: string) => Promise<void> }) | null;
  audio?.setSinkId?.(deviceId).catch(() => {});
}

function playTone(audio: AudioContext, out: AudioNode, tone: Tone, start: number) {
  const { f, to, at, dur, gain = 1, type = 'sine' } = tone;
  const t = start + at;
  // Fundamental más un armónico suave que se apaga antes: suena a campana, no a pitido.
  for (const [ratio, level, length] of [[1, 0.2, dur], [2, 0.05, dur * 0.45]] as const) {
    const osc = audio.createOscillator();
    const env = audio.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f * ratio, t);
    if (to) osc.frequency.exponentialRampToValueAtTime(to * ratio, t + length);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(level * gain, t + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, t + length);
    osc.connect(env).connect(out);
    osc.start(t);
    osc.stop(t + length + 0.02);
  }
}

function playApplause(audio: AudioContext, out: AudioNode, start: number) {
  const length = Math.round(audio.sampleRate * 0.03);
  const clap = audio.createBuffer(1, length, audio.sampleRate);
  const data = clap.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (length * 0.22));
  for (let i = 0; i < 42; i++) {
    const p = i / 42;
    const src = audio.createBufferSource();
    const band = audio.createBiquadFilter();
    const env = audio.createGain();
    src.buffer = clap;
    band.type = 'bandpass';
    band.frequency.value = 900 + Math.random() * 1500;
    band.Q.value = 0.9;
    env.gain.value = 0.55 * Math.sin(Math.PI * Math.min(1, p * 0.85 + 0.15)) * (0.5 + Math.random() * 0.5);
    src.connect(band).connect(env).connect(out);
    src.start(start + p * 1.5 + Math.random() * 0.05);
  }
}

export function playSound(name: SoundName) {
  if (!prefs.enabled || prefs.volume === 0) return;
  const now = performance.now();
  if (now - (lastPlayed[name] ?? -Infinity) < (MIN_GAP_MS[name] ?? 0)) return;
  lastPlayed[name] = now;
  try {
    const audio = getAudioContext();
    if (!audio || !master) return;
    master.gain.value = prefs.volume;
    const start = audio.currentTime + 0.01;
    if (name === 'applause') playApplause(audio, master, start);
    else for (const tone of TONES[name]) playTone(audio, master, tone, start);
  } catch {
    // Un sonido nunca debe interrumpir la clase.
  }
}
