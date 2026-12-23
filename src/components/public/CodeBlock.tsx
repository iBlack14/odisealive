import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { copyTextToClipboard } from '../../lib/clipboard';

export function CodeBlock({ title, code, isEn, controls }: { title: string; code: string; isEn?: boolean; controls?: React.ReactNode }) {
  const [feedback, setFeedback] = useState<'copied' | 'failed' | null>(null);

  async function copy() {
    const ok = await copyTextToClipboard(code);
    setFeedback(ok ? 'copied' : 'failed');
    setTimeout(() => setFeedback(null), 2400);
  }

  return (
    <div className="min-w-0 rounded-xl bg-night text-slate-200 border border-night-line overflow-hidden">
      <div className="px-4 py-2.5 border-b border-night-line flex items-center justify-between gap-3 text-xs text-slate-400">
        <span className="truncate font-mono" title={title}>{title}</span>
        {controls}
        <button
          type="button"
          onClick={copy}
          className="inline-flex items-center gap-1.5 shrink-0 font-semibold text-brand-sky hover:text-white cursor-pointer"
        >
          {feedback === 'copied' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          <span aria-live="polite">{feedback === 'copied' ? (isEn ? 'Copied' : 'Copiado') : isEn ? 'Copy' : 'Copiar'}</span>
        </button>
      </div>
      {feedback === 'failed' && <p role="status" className="px-4 pt-3 text-xs text-amber-200">{isEn ? 'Select the code and copy it manually.' : 'Selecciona el código y cópialo manualmente.'}</p>}
      <pre tabIndex={0} aria-label={title} className="p-4 text-[13px] font-mono overflow-auto max-h-[30rem] leading-relaxed"><code>{code}</code></pre>
    </div>
  );
}
