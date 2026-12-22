import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { copyTextToClipboard } from '../../lib/clipboard';

export function CodeBlock({ title, code, isEn }: { title: string; code: string; isEn?: boolean }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    await copyTextToClipboard(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="min-w-0 rounded-xl bg-night text-slate-200 border border-night-line overflow-hidden">
      <div className="px-4 py-2.5 border-b border-night-line flex items-center justify-between gap-3 text-xs text-slate-400">
        <span className="truncate">{title}</span>
        <button
          type="button"
          onClick={copy}
          className="inline-flex items-center gap-1.5 shrink-0 font-semibold text-brand-sky hover:text-white cursor-pointer"
        >
          {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          <span aria-live="polite">{copied ? (isEn ? 'Copied' : 'Copiado') : isEn ? 'Copy' : 'Copiar'}</span>
        </button>
      </div>
      <pre tabIndex={0} className="p-4 text-[13px] font-mono overflow-x-auto leading-relaxed">{code}</pre>
    </div>
  );
}
