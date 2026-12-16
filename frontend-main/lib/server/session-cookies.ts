import { NextResponse } from 'next/server';

const ACCESS_MAX_AGE = 15 * 60;
const REFRESH_MAX_AGE = 24 * 60 * 60;

function secureCookie(): boolean {
  return process.env.NODE_ENV === 'production';
}

export function attachSession(response: NextResponse, access: string, refresh?: string) {
  const secure = secureCookie();
  response.cookies.set('access_token', access, {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
    maxAge: ACCESS_MAX_AGE,
  });
  if (refresh) {
    response.cookies.set('refresh_token', refresh, {
      httpOnly: true,
      sameSite: 'lax',
      secure,
      path: '/',
      maxAge: REFRESH_MAX_AGE,
    });
  }
  response.cookies.set('logged_in', '1', {
    httpOnly: false,
    sameSite: 'lax',
    secure,
    path: '/',
    maxAge: REFRESH_MAX_AGE,
  });
}

export function clearSession(response: NextResponse) {
  const secure = secureCookie();
  for (const name of ['access_token', 'refresh_token', 'logged_in'] as const) {
    response.cookies.set(name, '', {
      httpOnly: name !== 'logged_in',
      sameSite: 'lax',
      secure,
      path: '/',
      maxAge: 0,
    });
  }
}
