import { useState } from 'react';
import { apiLanguages, requestSnippet, type ApiLanguage, type ExampleRequest } from '../lib/developerRequests';
import { CodeBlock } from './public/CodeBlock';

export function RequestExample({ request, isEn = false }: { request: ExampleRequest; isEn?: boolean }) {
  const [language, setLanguage] = useState<ApiLanguage>('curl');
  const code = requestSnippet(request, language, window.location.origin);
  return (
    <CodeBlock
      key={code}
      title={`${request.method} ${request.path}`}
      code={code}
      isEn={isEn}
      controls={
        <select
          aria-label={isEn ? 'Example language' : 'Lenguaje del ejemplo'}
          value={language}
          onChange={(event) => setLanguage(event.target.value as ApiLanguage)}
          className="ml-auto shrink-0 cursor-pointer rounded border border-night-line-strong bg-night-3 px-2 py-1 text-xs font-semibold text-white"
        >
          {Object.entries(apiLanguages).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      }
    />
  );
}
