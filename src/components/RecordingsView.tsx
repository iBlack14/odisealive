import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, FileText, Play, Search, Share2, Sparkles, Trash2 } from 'lucide-react';
import { apiFetch, resolveAccessToken } from '../lib/api';
import type { AttendanceRecord, RecordingItem } from '../shared/types';
import bgStudio from '../media/bg-studio.webp';

interface RecordingsViewProps {
  recordings: RecordingItem[];
  attendance: AttendanceRecord[];
  onRefresh: () => void;
}

export function RecordingsView({ recordings, attendance, onRefresh }: RecordingsViewProps) {
  const [selectedId, setSelectedId] = useState<string>(recordings[0]?.id || '');
  const [transcriptQuery, setTranscriptQuery] = useState('');
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [trimStartSec, setTrimStartSec] = useState(0);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [shareCopied, setShareCopied] = useState(false);
  const [accessToken, setAccessToken] = useState<string>('');
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const selected = useMemo(
    () => recordings.find((r) => r.id === selectedId) || recordings[0] || null,
    [recordings, selectedId],
  );

  useEffect(() => {
    let active = true;
    resolveAccessToken()
      .then((tok) => {
        if (active && tok) setAccessToken(tok);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [selected?.mediaUrl]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.playbackRate = playbackSpeed;
    }
  }, [playbackSpeed, selected?.id]);

  const mediaSrc = useMemo(() => {
    if (!selected?.mediaUrl || !accessToken) return '';
    const sep = selected.mediaUrl.includes('?') ? '&' : '?';
    return `${selected.mediaUrl}${sep}token=${encodeURIComponent(accessToken)}`;
  }, [selected?.mediaUrl, accessToken]);

  const downloadSrc = useMemo(() => {
    if (!mediaSrc) return '';
    return `${mediaSrc}&download=1`;
  }, [mediaSrc]);

  function seekVideo(sec: number) {
    setTrimStartSec(sec);
    if (videoRef.current) {
      videoRef.current.currentTime = sec;
      videoRef.current.play().catch(() => {});
    }
  }

  const filteredTranscript = useMemo(() => {
    if (!selected) return [];
    if (!transcriptQuery.trim()) return selected.transcript;
    const q = transcriptQuery.toLowerCase();
    return selected.transcript.filter(
      (line) => line.text.toLowerCase().includes(q) || line.speaker.toLowerCase().includes(q),
    );
  }, [selected, transcriptQuery]);

  async function handleGenerateSummary(recId: string) {
    setAiLoading(true);
    setAiError(null);
    try {
      await apiFetch(`/api/ai/summarize/${encodeURIComponent(recId)}`, { method: 'POST' });
      onRefresh();
    } catch (err: any) {
      setAiError(err.message);
    } finally {
      setAiLoading(false);
    }
  }

  async function handleDelete(recId: string) {
    try {
      await apiFetch(`/api/recordings/${encodeURIComponent(recId)}`, { method: 'DELETE' });
      onRefresh();
    } catch (err: any) {
      setAiError(err.message);
    }
  }

  function exportAttendanceCsv() {
    const headers = ['Sala', 'Participante', 'Rol', 'Ingreso', 'Salida', 'Duracion(seg)', 'Atencion(%)'];
    const rows = attendance.map((a) => [
      `"${a.roomTitle.replace(/"/g, '""')}"`,
      `"${a.participantName.replace(/"/g, '""')}"`,
      a.role,
      a.joinedAt,
      a.leftAt || 'En curso',
      String(a.durationSec),
      String(a.attentionScorePct),
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `odisea-asistencia-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  }

  function copyShareLink(rec: RecordingItem) {
    const link = `${window.location.origin}/?recording=${encodeURIComponent(rec.id)}&start=${trimStartSec}`;
    navigator.clipboard?.writeText(link).catch(() => {});
    setShareCopied(true);
    setTimeout(() => setShareCopied(false), 2000);
  }

  const fmtTime = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Grabaciones en la nube, transcripción e IA
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Búsqueda dentro de transcripciones, capítulos automáticos, resúmenes ejecutivos y asistencia exportable.
          </p>
        </div>

        <button
          type="button"
          onClick={exportAttendanceCsv}
          className="self-start sm:self-auto inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
        >
          <Download className="w-4 h-4" />
          <span>Exportar asistencia (CSV)</span>
        </button>
      </div>

      {recordings.length === 0 ? (
        <div className="border border-line dark:border-night-line rounded-xl p-10 text-center bg-white dark:bg-night-2">
          <p className="text-sm font-semibold text-ink dark:text-white">Aún no hay grabaciones guardadas.</p>
          <p className="text-xs text-muted dark:text-slate-400 mt-1">Inicia y detén una grabación dentro de una sala para verla aquí.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Recordings Sidebar List */}
          <div className="lg:col-span-4 border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900 divide-y divide-slate-200 dark:divide-slate-800">
            {recordings.map((rec) => (
              <button
                key={rec.id}
                type="button"
                onClick={() => {
                  setSelectedId(rec.id);
                  setTrimStartSec(0);
                }}
                className={`w-full text-left p-4 transition-colors cursor-pointer ${
                  selected?.id === rec.id ? 'bg-brand-soft dark:bg-night-3' : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                }`}
              >
                <p className="text-sm font-semibold text-slate-900 dark:text-white line-clamp-1">{rec.title}</p>
                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-1">
                  <span>{fmtTime(rec.durationSec)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{rec.sizeMb} MB</span>
                  {rec.mediaUrl && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-emerald-600 dark:text-emerald-400 font-medium">Video</span>
                    </>
                  )}
                  {rec.courseCode && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{rec.courseCode}</span>
                    </>
                  )}
                </div>
              </button>
            ))}
          </div>

          {/* Selected Recording Detail */}
          {selected && (
            <div className="lg:col-span-8 min-w-0 space-y-6">
              {/* Player & Trim */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900 overflow-hidden">
                <div className="aspect-video bg-slate-950 relative flex items-center justify-center">
                  {selected.mediaUrl && mediaSrc ? (
                    <video
                      ref={videoRef}
                      src={mediaSrc}
                      controls
                      playsInline
                      preload="metadata"
                      aria-label={`Reproductor de grabación: ${selected.title}`}
                      onLoadedMetadata={() => {
                        if (videoRef.current) videoRef.current.playbackRate = playbackSpeed;
                      }}
                      className="w-full h-full object-contain bg-slate-950"
                    />
                  ) : (
                    <>
                      <img
                        src={bgStudio} loading="lazy" decoding="async"
                        alt={selected.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover opacity-55"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-transparent to-transparent flex flex-col justify-between p-5">
                        <div className="flex items-center justify-between text-xs text-slate-300">
                          <span className="font-mono">Inicio recorte: {fmtTime(trimStartSec)}</span>
                          <span className="text-[12px] px-2 py-0.5 rounded bg-slate-900/90 border border-slate-700">
                            {selected.mediaUrl ? 'Cargando reproductor...' : 'Solo transcripción'}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4">
                          <div>
                            <p className="text-base font-semibold text-white">{selected.title}</p>
                            <p className="text-xs text-slate-300 tabular-nums">
                              Duración: {fmtTime(selected.durationSec)} · Velocidad actual: {playbackSpeed}x
                            </p>
                          </div>
                          <span className="w-11 h-11 rounded-full bg-brand text-white flex items-center justify-center">
                            <Play className="w-5 h-5" />
                          </span>
                        </div>
                      </div>
                    </>
                  )}
                </div>

                <div className="p-4 flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 dark:border-slate-800">
                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 rounded-lg p-1 border border-slate-200 dark:border-slate-700">
                      {[0.75, 1, 1.25, 1.5, 2].map((spd) => (
                        <button
                          key={spd}
                          type="button"
                          onClick={() => setPlaybackSpeed(spd)}
                          className={`px-2 py-0.5 rounded text-[12px] font-mono cursor-pointer ${
                            playbackSpeed === spd ? 'bg-brand text-white' : 'text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {spd}x
                        </button>
                      ))}
                    </div>
                    <label htmlFor="trim-range" className="text-slate-600 dark:text-slate-300 font-medium">
                      Ir a segundo:
                    </label>
                    <input
                      id="trim-range"
                      type="range"
                      min={0}
                      max={Math.max(60, selected.durationSec - 1)}
                      value={trimStartSec}
                      onChange={(e) => seekVideo(Number(e.target.value))}
                      className="w-28 sm:w-40 accent-brand"
                    />
                    <span className="font-mono tabular-nums">{fmtTime(trimStartSec)}</span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {downloadSrc && (
                      <a
                        href={downloadSrc}
                        download={`${selected.title.replace(/[^a-zA-Z0-9_-]+/g, '_')}.${selected.mimeType?.includes('mp4') ? 'mp4' : 'webm'}`}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-brand hover:bg-brand-hover text-white text-xs font-semibold cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Descargar video</span>
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => copyShareLink(selected)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      <span>{shareCopied ? 'Enlace copiado' : 'Compartir con caducidad'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(selected.id)}
                      aria-label={`Eliminar grabación ${selected.title}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-500/30 text-red-500 text-xs font-medium hover:bg-red-500/10 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Eliminar</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* AI Summary */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <h2 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-brand dark:text-brand-sky shrink-0" />
                    <span>Resumen automático y acuerdos (Gemini IA)</span>
                  </h2>
                  <button
                    type="button"
                    disabled={aiLoading}
                    onClick={() => handleGenerateSummary(selected.id)}
                    className="self-start sm:self-auto px-3.5 py-2 rounded-lg bg-brand hover:bg-brand-hover text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {aiLoading ? 'Analizando...' : selected.summary ? 'Regenerar resumen IA' : 'Generar resumen IA'}
                  </button>
                </div>

                {aiError && (
                  <div role="alert" className="p-3 rounded-lg bg-red-500/10 border border-red-500/40 text-xs text-red-600 dark:text-red-300">
                    {aiError}
                  </div>
                )}

                {selected.summary ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                    <div className="space-y-1.5">
                      <p className="font-semibold text-slate-900 dark:text-white">Puntos clave</p>
                      <ul className="space-y-1 text-slate-600 dark:text-slate-300 list-disc pl-4">
                        {selected.summary.keyPoints.map((pt, i) => (
                          <li key={i}>{pt}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="space-y-1.5">
                      <p className="font-semibold text-slate-900 dark:text-white">Acuerdos y tareas pendientes</p>
                      <ul className="space-y-1 text-slate-600 dark:text-slate-300 list-disc pl-4">
                        {selected.summary.agreements.map((ag, i) => (
                          <li key={`ag-${i}`}>{ag}</li>
                        ))}
                        {selected.summary.actionItems.map((act, i) => (
                          <li key={`act-${i}`} className="text-brand dark:text-brand-sky">
                            {act}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">
                    Haz clic en &quot;Generar resumen IA&quot; para extraer acuerdos, tareas y capítulos desde la transcripción.
                  </p>
                )}
              </div>

              {/* Searchable Transcript */}
              <div className="border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900 p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <h2 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <FileText className="w-4 h-4 text-brand dark:text-brand-sky" />
                    <span>Transcripción y capítulos</span>
                  </h2>
                  <div className="relative w-full sm:w-64">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="search"
                      value={transcriptQuery}
                      onChange={(e) => setTranscriptQuery(e.target.value)}
                      placeholder="Buscar palabra o expositor..."
                      className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
                    />
                  </div>
                </div>

                {selected.summary?.chapters && selected.summary.chapters.length > 0 && (
                  <div className="flex flex-wrap gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
                    {selected.summary.chapters.map((ch, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => seekVideo(ch.timeSec)}
                        className="px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-800 text-[12px] font-medium hover:bg-brand-hover/15 cursor-pointer"
                      >
                        <span className="font-mono text-brand dark:text-brand-sky mr-1.5">{fmtTime(ch.timeSec)}</span>
                        {ch.title}
                      </button>
                    ))}
                  </div>
                )}

                <div className="space-y-2.5 max-h-64 overflow-y-auto">
                  {filteredTranscript.map((line, i) => (
                    <div key={i} className="flex items-start gap-3 text-xs">
                      <button
                        type="button"
                        onClick={() => seekVideo(line.timeSec)}
                        className="font-mono tabular-nums text-brand dark:text-brand-sky hover:underline shrink-0 pt-0.5 cursor-pointer"
                      >
                        {fmtTime(line.timeSec)}
                      </button>
                      <div>
                        <span className="font-semibold text-slate-900 dark:text-white">{line.speaker}: </span>
                        <span className="text-slate-600 dark:text-slate-300">{line.text}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Attendance Table */}
      <div className="border border-line dark:border-night-line rounded-xl bg-white dark:bg-night-2 overflow-hidden">
        <div className="px-4 sm:px-5 py-4 border-b border-line-soft dark:border-night-line flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-base font-bold text-ink dark:text-white">
            Registro automático de asistencia
          </h2>
          <span className="text-xs text-muted dark:text-slate-400 tabular-nums">{attendance.length} ingresos</span>
        </div>
        {attendance.length === 0 ? (
          <p className="p-6 text-xs text-muted dark:text-slate-400">
            Aún no hay registros de asistencia en tu organización.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-xs">
              <thead className="bg-canvas dark:bg-night-1 text-muted dark:text-slate-400 border-b border-line-soft dark:border-night-line">
                <tr>
                  <th className="py-3 px-4 font-medium">Participante</th>
                  <th className="py-3 px-4 font-medium">Sala / Curso</th>
                  <th className="py-3 px-4 font-medium">Rol</th>
                  <th className="py-3 px-4 font-medium text-right">Permanencia</th>
                  <th className="py-3 px-4 font-medium text-right">Atención</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-soft dark:divide-night-line">
                {attendance.slice(0, 15).map((a) => (
                  <tr key={a.id} className="hover:bg-canvas dark:hover:bg-night-3/60">
                    <td className="py-3 px-4 font-medium text-ink dark:text-white">{a.participantName}</td>
                    <td className="py-3 px-4 text-body dark:text-slate-300">{a.roomTitle}</td>
                    <td className="py-3 px-4 capitalize text-muted dark:text-slate-400">{a.role}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {Math.max(1, Math.round(a.durationSec / 60))} min
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                      {a.attentionScorePct}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
