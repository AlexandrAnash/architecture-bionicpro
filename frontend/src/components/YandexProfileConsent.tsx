import { useState } from 'react';

type ProfileStatus = 'ready' | 'saving' | 'saved' | 'skipped' | 'expired' | 'error';

export function YandexProfileConsent() {
  const [profileStatus, setProfileStatus] = useState<ProfileStatus>('ready');

  async function saveProfile() {
    setProfileStatus('saving');

    try {
      const response = await fetch('/auth/yandex-profile', { method: 'POST' });
      if (response.status === 401) {
        setProfileStatus('expired');
        return;
      }

      setProfileStatus(response.ok ? 'saved' : 'error');
    } catch {
      setProfileStatus('error');
    }
  }

  if (profileStatus === 'skipped') return null;

  if (profileStatus === 'saved') {
    return <p className="mb-6" role="status">Профиль Яндекса сохранён.</p>;
  }

  if (profileStatus === 'expired') {
    return (
      <p className="mb-6" role="alert">
        Сессия истекла. <a href="/auth/login" className="underline">Войти снова</a>
      </p>
    );
  }

  const saving = profileStatus === 'saving';

  return (
    <section className="mb-6 rounded border border-gray-200 p-4" aria-label="Согласие на сохранение профиля">
      <p>Разрешить BionicPRO получить и сохранить данные профиля Яндекса?</p>
      <div className="mt-3 flex flex-wrap gap-3">
        <button
          type="button"
          className="rounded bg-blue-600 px-3 py-2 text-white hover:bg-blue-700 disabled:opacity-50"
          disabled={saving}
          onClick={saveProfile}
        >
          {saving ? 'Сохраняем…' : 'Разрешить'}
        </button>
        <button
          type="button"
          className="rounded border border-gray-300 px-3 py-2 hover:bg-gray-100 disabled:opacity-50"
          disabled={saving}
          onClick={() => setProfileStatus('skipped')}
        >
          Пропустить
        </button>
      </div>
      {profileStatus === 'error' && (
        <p className="mt-3 text-red-700" role="alert">
          Не удалось сохранить профиль. Попробуйте ещё раз.
        </p>
      )}
    </section>
  );
}
