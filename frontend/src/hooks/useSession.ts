import { useEffect, useRef, useState } from 'react';

type SessionState =
  | { authStatus: 'authenticated'; showYandexProfileConsent: boolean }
  | { authStatus: 'loading' | 'anonymous' | 'error'; showYandexProfileConsent: false };

async function loadSession(): Promise<SessionState> {
  const response = await fetch('/auth/session');

  if (response.status === 401) {
    return { authStatus: 'anonymous', showYandexProfileConsent: false };
  }

  if (!response.ok) {
    return { authStatus: 'error', showYandexProfileConsent: false };
  }

  const data: {
    authenticated?: unknown;
    signedInWithYandex?: unknown;
    yandexProfileSaved?: unknown;
  } | null = await response.json();
  if (data?.authenticated !== true) {
    return { authStatus: 'error', showYandexProfileConsent: false };
  }

  return {
    authStatus: 'authenticated',
    showYandexProfileConsent: data.signedInWithYandex === true && data.yandexProfileSaved !== true,
  };
}

export function useSession(): SessionState {
  const [session, setSession] = useState<SessionState>({
    authStatus: 'loading',
    showYandexProfileConsent: false,
  });
  const sessionCheck = useRef<Promise<SessionState> | null>(null);

  useEffect(() => {
    let active = true;
    sessionCheck.current ??= loadSession();

    sessionCheck.current
      .then((result) => {
        if (active) setSession(result);
      })
      .catch(() => {
        if (active) setSession({ authStatus: 'error', showYandexProfileConsent: false });
      });

    return () => {
      active = false;
    };
  }, []);

  return session;
}
