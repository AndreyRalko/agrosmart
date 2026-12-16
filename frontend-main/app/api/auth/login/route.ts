import { NextResponse } from 'next/server';
import { attachSession } from '@/lib/server/session-cookies';

const BACKEND = process.env.BACKEND_INTERNAL_URL || 'http://127.0.0.1:8001';

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: 'Некорректный запрос' }, { status: 400 });
  }

  const forwarded = request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || '';
  const upstream = await fetch(`${BACKEND}/token/`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Accept-Language': 'ru',
      ...(forwarded ? { 'X-Forwarded-For': forwarded } : {}),
    },
    body: JSON.stringify(body),
    cache: 'no-store',
  });

  const data = await upstream.json().catch(() => ({}));
  if (!upstream.ok || typeof data.access !== 'string') {
    const message = upstream.status === 429
      ? 'Слишком много попыток входа. Подождите минуту.'
      : 'Неверный логин или пароль';
    return NextResponse.json({ message }, { status: upstream.status || 401 });
  }

  const response = NextResponse.json({ detail: 'ok' });
  attachSession(response, data.access, typeof data.refresh === 'string' ? data.refresh : undefined);
  return response;
}
