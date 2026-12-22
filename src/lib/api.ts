import { auth } from './firebase';

// Memory-held bearer token for email/password sessions (never stored in localStorage/sessionStorage)
let memoryToken: string | null = null;

export function setAuthToken(token: string | null) {
  memoryToken = token;
}

export function getAuthToken(): string | null {
  return memoryToken;
}

export async function resolveAccessToken(): Promise<string | null> {
  if (memoryToken) return memoryToken;
  try {
    await auth.authStateReady();
    const fbUser = auth.currentUser;
    if (fbUser) {
      return await fbUser.getIdToken();
    }
  } catch {
    // No Firebase session available
  }
  return null;
}

export async function apiFetch<T = any>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers || {});
  if (!headers.has('Content-Type') && init.body && typeof init.body === 'string') {
    headers.set('Content-Type', 'application/json');
  }

  if (!headers.has('Authorization')) {
    if (memoryToken) {
      headers.set('Authorization', `Bearer ${memoryToken}`);
    } else {
      try {
        await auth.authStateReady();
        const fbUser = auth.currentUser;
        if (fbUser) {
          const idToken = await fbUser.getIdToken();
          headers.set('Authorization', `Bearer ${idToken}`);
        }
      } catch {
        // Proceed without Authorization header for public endpoints
      }
    }
  }

  const res = await fetch(path, { ...init, headers });
  const text = await res.text();
  let data: any = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { error: text };
  }
  if (!res.ok) {
    const errMsg =
      typeof data?.error === 'string'
        ? data.error
        : data?.error?.message || `Error ${res.status} al comunicarse con el servidor.`;
    throw new Error(errMsg);
  }
  return data as T;
}
