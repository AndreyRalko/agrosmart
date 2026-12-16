import { NextResponse } from 'next/server';
import { attachSession, clearSession } from '@/lib/server/session-cookies';

const BACKEND = process.env.BACKEND_INTERNAL_URL || 'http://127.0.0.1:8001';

export async function POST(request: Request) {
  const refresh = request.headers.get('cookie')
    ?.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith('refresh_token='))
    ?.slice('refresh_token='.length);

  if (!refresh) {
    const response = NextResponse.json({ message: 'Сессия закончилась' }, { status: 401 });
    clearSession(response);
    return response;
  }

  const forwarded = request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || '';
  const upstream = await fetch(`${BACKEND}/token/refresh/`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Accept-Language': 'ru',
      ...(forwarded ? { 'X-Forwarded-For': forwarded } : {}),
    },
    body: JSON.stringify({ refresh: decodeURIComponent(refresh) }),
    cache: 'no-store',
  });

  const data = await upstream.json().catch(() => ({}));
  if (!upstream.ok || typeof data.access !== 'string') {
    const response = NextResponse.json({ message: 'Сессия закончилась' }, { status: 401 });
    clearSession(response);
    return response;
  }

  const response = NextResponse.json({ detail: 'ok' });
  attachSession(response, data.access, typeof data.refresh === 'string' ? data.refresh : undefined);
  return response;
}
