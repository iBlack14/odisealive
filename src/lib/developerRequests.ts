export const apiLanguages = {
  curl: 'cURL',
  node: 'Node.js',
  python: 'Python',
  php: 'PHP',
} as const;

export type ApiLanguage = keyof typeof apiLanguages;

export interface ExampleRequest {
  method: 'GET' | 'POST';
  path: string;
  body?: Record<string, string | number>;
  public?: boolean;
}

export const roomListRequest: ExampleRequest = { method: 'GET', path: '/api/v1/rooms?limit=10' };

export function embedSessionRequest(roomCode: string, origin: string): ExampleRequest {
  return {
    method: 'POST',
    path: '/api/v1/embed-sessions',
    body: { roomCode, participantName: 'Camila Torres', role: 'participant', origin },
  };
}

// The console sends this same request. Only the authentication source changes in the examples.
export function requestSnippet(request: ExampleRequest, language: ApiLanguage, baseUrl: string): string {
  const url = JSON.stringify(baseUrl + request.path);
  const body = request.body && JSON.stringify(request.body, null, 2);
  const authenticated = !request.public;

  if (language === 'curl') {
    const args = [`curl ${url}`];
    if (authenticated) args.push('-H "X-API-Key: $ODISEA_API_KEY"');
    if (body) args.push('-H "Content-Type: application/json"', `--data '${body.replaceAll("'", "'\\''")}'`);
    return args.join(' \\\n  ');
  }

  if (language === 'node') {
    const options: string[] = [];
    if (request.method !== 'GET') options.push(`  method: '${request.method}',`);
    const headers = [
      ...(authenticated ? ["    'X-API-Key': process.env.ODISEA_API_KEY,"] : []),
      ...(body ? ["    'Content-Type': 'application/json',"] : []),
    ];
    if (headers.length) options.push(`  headers: {\n${headers.join('\n')}\n  },`);
    if (body) options.push(`  body: JSON.stringify(${body.replaceAll('\n', '\n  ')}),`);
    const init = options.length ? `, {\n${options.join('\n')}\n}` : '';
    return `const response = await fetch(${url}${init});\nif (!response.ok) throw new Error(await response.text());\nconsole.log(await response.json());`;
  }

  if (language === 'python') {
    const args = [`    ${url},`];
    if (authenticated) args.push('    headers={"X-API-Key": os.environ["ODISEA_API_KEY"]},');
    if (body) args.push(`    json=${body.replaceAll('\n', '\n    ')},`);
    args.push('    timeout=10,');
    return `${authenticated ? 'import os\n' : ''}import requests\n\nresponse = requests.${request.method.toLowerCase()}(\n${args.join('\n')}\n)\nresponse.raise_for_status()\nprint(response.json())`;
  }

  const headers = [
    ...(authenticated ? ["    'X-API-Key: ' . getenv('ODISEA_API_KEY'),"] : []),
    ...(body ? ["    'Content-Type: application/json',"] : []),
  ];
  const options = ['  CURLOPT_RETURNTRANSFER => true,'];
  if (headers.length) options.push(`  CURLOPT_HTTPHEADER => [\n${headers.join('\n')}\n  ],`);
  if (body) {
    const literal = body.replaceAll('\\', '\\\\').replaceAll("'", "\\'");
    options.push('  CURLOPT_POST => true,', `  CURLOPT_POSTFIELDS => '${literal}',`);
  }
  return `<?php\n$ch = curl_init(${url});\ncurl_setopt_array($ch, [\n${options.join('\n')}\n]);\necho curl_exec($ch);\ncurl_close($ch);`;
}
