import React, { useEffect, useRef, useState } from 'react';
import { Circle, Download, Eraser, Pencil, Square, Trash2, Type } from 'lucide-react';
import type { WhiteboardStroke } from '../shared/types';

interface WhiteboardCanvasProps {
  strokes: WhiteboardStroke[];
  onAddStroke: (stroke: WhiteboardStroke) => void;
  onClear: () => void;
  canClear: boolean;
}

export function WhiteboardCanvas({ strokes, onAddStroke, onClear, canClear }: WhiteboardCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [tool, setTool] = useState<'pen' | 'rect' | 'circle' | 'text' | 'eraser'>('pen');
  const [color, setColor] = useState('#0866f5');
  const [drawing, setDrawing] = useState(false);
  const currentPointsRef = useRef<Array<{ x: number; y: number }>>([]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle studio dot grid
    ctx.fillStyle = 'rgba(148, 163, 184, 0.28)';
    for (let x = 20; x < canvas.width; x += 24) {
      for (let y = 20; y < canvas.height; y += 24) {
        ctx.fillRect(x, y, 1.5, 1.5);
      }
    }

    for (const s of strokes) {
      if (!s.points || s.points.length === 0) continue;
      ctx.save();
      ctx.strokeStyle = s.tool === 'eraser' ? '#ffffff' : s.color;
      ctx.fillStyle = s.color;
      ctx.lineWidth = s.tool === 'eraser' ? 18 : s.width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (s.tool === 'pen' || s.tool === 'eraser') {
        ctx.beginPath();
        ctx.moveTo(s.points[0].x, s.points[0].y);
        for (let i = 1; i < s.points.length; i++) {
          ctx.lineTo(s.points[i].x, s.points[i].y);
        }
        ctx.stroke();
      } else if (s.tool === 'rect' && s.points.length >= 2) {
        const start = s.points[0];
        const end = s.points[s.points.length - 1];
        ctx.strokeRect(start.x, start.y, end.x - start.x, end.y - start.y);
      } else if (s.tool === 'circle' && s.points.length >= 2) {
        const start = s.points[0];
        const end = s.points[s.points.length - 1];
        const r = Math.hypot(end.x - start.x, end.y - start.y);
        ctx.beginPath();
        ctx.arc(start.x, start.y, r, 0, Math.PI * 2);
        ctx.stroke();
      } else if (s.tool === 'text' && s.text) {
        ctx.font = '15px "DM Sans", sans-serif';
        ctx.fillText(s.text, s.points[0].x, s.points[0].y);
      }
      ctx.restore();
    }
  }, [strokes]);

  function getCoords(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  }

  function handlePointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    const pt = getCoords(e);
    if (tool === 'text') {
      const label = window.prompt('Texto en pizarra:')?.trim();
      if (label) {
        onAddStroke({
          id: `st_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          tool: 'text',
          color,
          width: 2,
          points: [pt],
          text: label,
          authorId: 'local',
        });
      }
      return;
    }
    setDrawing(true);
    currentPointsRef.current = [pt];
  }

  function handlePointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawing) return;
    const pt = getCoords(e);
    currentPointsRef.current.push(pt);
  }

  function handlePointerUp() {
    if (!drawing) return;
    setDrawing(false);
    const pts = currentPointsRef.current;
    currentPointsRef.current = [];
    if (pts.length === 0) return;
    onAddStroke({
      id: `st_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      tool,
      color,
      width: 3,
      points: pts,
      authorId: 'local',
    });
  }

  function handleDownloadPng() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = `odisea-pizarra-${Date.now()}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  }

  return (
    <div className="flex flex-col h-full space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          {(
            [
              { id: 'pen', icon: Pencil, label: 'Lápiz' },
              { id: 'rect', icon: Square, label: 'Rectángulo' },
              { id: 'circle', icon: Circle, label: 'Círculo' },
              { id: 'text', icon: Type, label: 'Texto' },
              { id: 'eraser', icon: Eraser, label: 'Borrador' },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                aria-label={item.label}
                onClick={() => setTool(item.id)}
                className={`p-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                  tool === item.id
                    ? 'bg-brand border-brand text-white'
                    : 'bg-canvas border-line text-body hover:text-ink'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5">
          {['#0866f5', '#11243b', '#16a34a', '#f59e0b', '#ef4444'].map((c) => (
            <button
              key={c}
              type="button"
              aria-label={`Color ${c}`}
              onClick={() => setColor(c)}
              className={`w-5 h-5 rounded-full border cursor-pointer ${
                color === c ? 'ring-2 ring-brand ring-offset-1 border-white' : 'border-line'
              }`}
              style={{ backgroundColor: c }}
            />
          ))}
          <button
            type="button"
            aria-label="Guardar pizarra como imagen"
            onClick={handleDownloadPng}
            className="p-2 rounded-lg bg-canvas border border-line text-body hover:text-ink cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
          {canClear && (
            <button
              type="button"
              aria-label="Limpiar pizarra"
              onClick={onClear}
              className="p-2 rounded-lg bg-red-50 border border-red-200 text-red-600 hover:bg-red-100 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      <canvas
        ref={canvasRef}
        data-testid="whiteboard-canvas"
        width={640}
        height={420}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        className="w-full aspect-[16/10] rounded-lg border border-line cursor-crosshair touch-none bg-white shadow-inner"
      />
      <p className="text-[12px] text-muted">
        Sincronizada en tiempo real con todos los participantes. Haz clic y arrastra para dibujar.
      </p>
    </div>
  );
}
