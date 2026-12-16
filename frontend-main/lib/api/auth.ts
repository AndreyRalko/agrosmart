function clearLegacyTokenStorage(): void {
  if (typeof window === 'undefined') return;
  localStorage.removeItem('access_token');
  localStorage.removeItem('refresh_token');
}

function hasSessionCookie(): boolean {
  if (typeof document === 'undefined') return false;
  return document.cookie.split(';').some((part) => part.trim().startsWith('logged_in='));
}

export async function login(username: string, password: string): Promise<void> {
  const response = await fetch('/api/auth/login', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Accept-Language': 'ru',
    },
    body: JSON.stringify({ username, password }),
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({ message: 'Неверный логин или пароль' }));
    throw new Error(error.message || 'Неверный логин или пароль');
  }

  clearLegacyTokenStorage();
}

export async function refreshToken(): Promise<void> {
  const response = await fetch('/api/auth/refresh', {
    method: 'POST',
    headers: { 'Accept-Language': 'ru' },
  });

  if (!response.ok) {
    clearLegacyTokenStorage();
    throw new Error('Сессия закончилась');
  }
}

export function logout(): void {
  if (typeof window === 'undefined') return;
  clearLegacyTokenStorage();
  void fetch('/api/auth/logout', { method: 'POST' }).finally(() => {
    window.location.href = '/login';
  });
}

export function isAuthenticated(): boolean {
  return hasSessionCookie();
}
