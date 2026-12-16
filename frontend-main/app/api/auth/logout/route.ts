import { NextResponse } from 'next/server';
import { clearSession } from '@/lib/server/session-cookies';

const BACKEND = process.env.BACKEND_INTERNAL_URL || 'http://127.0.0.1:8001';

export async function POST(request: Request) {
  const refresh = request.headers.get('cookie')
    ?.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith('refresh_token='))
    ?.slice('refresh_token='.length);

  if (refresh) {
    await fetch(`${BACKEND}/token/blacklist/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh: decodeURIComponent(refresh) }),
      cache: 'no-store',
    }).catch(() => undefined);
  }

  const response = NextResponse.json({ detail: 'ok' });
  clearSession(response);
  return response;
}
