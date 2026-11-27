import { useEffect, useState } from 'react';
import axios from 'axios';
import type { HealthResponse } from '@medislot/shared';
import { Activity, Database, Server } from 'lucide-react';

export default function App() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    axios
      .get<HealthResponse>('/api/health')
      .then((res) => {
        if (active) {
          setHealth(res.data);
          setError(null);
        }
      })
      .catch(() => {
        if (active) {
          setError('Unable to reach NestJS API at /api/health');
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="min-h-screen flex items-center justify-center p-6">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="flex items-center gap-3 mb-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-600 text-white">
            <Activity className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-semibold text-slate-900">MediSlot</h1>
            <p className="text-sm text-slate-500">Turborepo · React + Vite · NestJS · TypeORM · MySQL</p>
          </div>
        </div>

        <div className="mt-6 space-y-3 rounded-xl bg-slate-50 p-4 border border-slate-100">
          <div className="flex items-center justify-between text-sm">
            <span className="flex items-center gap-2 text-slate-600">
              <Server className="h-4 w-4" />
              API Status
            </span>
            {loading ? (
              <span className="text-slate-400">Checking...</span>
            ) : error ? (
              <span className="font-medium text-rose-600">Offline</span>
            ) : (
              <span className="font-medium text-emerald-600">{health?.status}</span>
            )}
          </div>

          <div className="flex items-center justify-between text-sm">
            <span className="flex items-center gap-2 text-slate-600">
              <Database className="h-4 w-4" />
              MySQL (TypeORM)
            </span>
            {loading ? (
              <span className="text-slate-400">Checking...</span>
            ) : error ? (
              <span className="font-medium text-slate-400">Unknown</span>
            ) : (
              <span
                className={
                  health?.database === 'connected'
                    ? 'font-medium text-emerald-600'
                    : 'font-medium text-amber-600'
                }
              >
                {health?.database}
              </span>
            )}
          </div>

          {error && <p className="pt-2 text-xs text-rose-600">{error}</p>}
        </div>
      </div>
    </main>
  );
}
