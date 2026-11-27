import React, { useState } from 'react';
import { useSession } from '../hooks/useSession';
import { YandexProfileConsent } from './YandexProfileConsent';

const ReportPage: React.FC = () => {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { authStatus, showYandexProfileConsent } = useSession();

  async function downloadReport(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const start = new Date(from);
    const end = new Date(to);
    if (!(start < end)) {
      setError('Конец периода должен быть позже начала.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ from: start.toISOString(), to: end.toISOString() });
      const response = await fetch('/reports?' + params);
      if (!response.ok) {
        const body = await response.json();
        throw new Error(body.error ?? 'Не удалось получить отчёт.');
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = 'prosthesis-report.json';
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось получить отчёт.');
    } finally {
      setLoading(false);
    }
  }

  if (authStatus === 'loading') {
    return <div>Loading...</div>;
  }

  if (authStatus === 'anonymous' || authStatus === 'error') {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-gray-100">
        {authStatus === 'error' && <div>была ошибка!</div>}
        <a
          href='/auth/login'
          className="px-4 py-2 bg-blue-500 text-white rounded hover:bg-blue-600"
        >
          Login
        </a>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center justify-center min-h-screen bg-gray-100">
      <div className="p-8 bg-white rounded-lg shadow-md">
        <h1 className="text-2xl font-bold mb-6">Usage Reports</h1>
        {showYandexProfileConsent && <YandexProfileConsent />}
        
        <form onSubmit={downloadReport} className="flex flex-col gap-3">
          <p>Часовой пояс: {Intl.DateTimeFormat().resolvedOptions().timeZone}</p>
          <label>Начало периода
            <input required type="datetime-local" step="1" value={from}
              onChange={event => setFrom(event.target.value)} />
          </label>
          <label>Конец периода (исключая)
            <input required type="datetime-local" step="1" value={to}
              onChange={event => setTo(event.target.value)} />
          </label>
          <button type="submit" disabled={loading}
            className="px-4 py-2 bg-blue-500 text-white rounded hover:bg-blue-600 disabled:opacity-50">
            {loading ? 'Готовим отчёт…' : 'Скачать отчёт'}
          </button>
        </form>

        {error && (
          <div className="mt-4 p-4 bg-red-100 text-red-700 rounded">
            {error}
          </div>
        )}
      </div>
    </div>
  );
};

export default ReportPage;
