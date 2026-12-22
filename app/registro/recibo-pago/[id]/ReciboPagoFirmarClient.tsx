'use client';

import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import FirmaDigital, { type FirmaDigitalGuardado } from '@/app/registro/components/FirmaDigital';

type Meta = {
  recibo_id: string;
  estado: string;
  nombre_completo: string;
  documento: string;
  empresa: string;
  empresa_rif: string;
  obra: string;
  semana_inicio: string | null;
  semana_fin: string | null;
  neto_usd: number;
  neto_ves: number;
  pdf_url?: string;
  firmado?: boolean;
  observacion_nota?: string | null;
};

const inputClass =
  'w-full rounded-xl border border-zinc-300 bg-white px-3 py-3 text-base text-zinc-900';

export default function ReciboPagoFirmarClient({ reciboId }: { reciboId: string }) {
  const search = useSearchParams();
  const token = (search.get('token') ?? '').trim();
  const [meta, setMeta] = useState<Meta | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [cedulaConf, setCedulaConf] = useState('');
  const [consentimiento, setConsentimiento] = useState(false);
  const [firma, setFirma] = useState<FirmaDigitalGuardado | null>(null);
  const [obs, setObs] = useState('');
  const [busy, setBusy] = useState(false);
  const [hecho, setHecho] = useState<'firmado' | 'observado' | null>(null);

  const cargar = useCallback(async () => {
    if (!token) {
      setError('Falta el enlace personal (token).');
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const r = await fetch(
        `/api/registro/recibo-pago/meta?recibo_id=${encodeURIComponent(reciboId)}&token=${encodeURIComponent(token)}`,
        { cache: 'no-store' },
      );
      const j = (await r.json()) as Meta & { error?: string };
      if (!r.ok) throw new Error(j.error ?? 'No se pudo abrir el recibo');
      setMeta(j);
      await fetch('/api/registro/recibo-pago/visto', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ recibo_id: reciboId, token }),
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [reciboId, token]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const firmar = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await fetch('/api/registro/recibo-pago/firmar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recibo_id: reciboId,
          token,
          firma_png: firma?.dataUrl,
          cedula_confirmacion: cedulaConf,
          consentimiento,
        }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? 'No se pudo firmar');
      setHecho('firmado');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const observar = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await fetch('/api/registro/recibo-pago/observar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ recibo_id: reciboId, token, nota: obs }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? 'No se envió la observación');
      setHecho('observado');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-zinc-50 px-4">
        <Loader2 className="h-6 w-6 animate-spin text-zinc-500" />
      </main>
    );
  }

  if (error && !meta) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-zinc-50 px-4">
        <p className="max-w-md text-center text-sm text-red-700">{error}</p>
      </main>
    );
  }

  if (hecho) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-zinc-50 px-4">
        <div className="max-w-md rounded-2xl bg-white p-6 text-center shadow">
          <h1 className="text-xl font-bold text-zinc-900">
            {hecho === 'firmado' ? 'Recibo firmado' : 'Observación enviada'}
          </h1>
          <p className="mt-3 text-sm text-zinc-600">
            {hecho === 'firmado'
              ? 'Recibimos su firma. RRHH conserva el PDF firmado.'
              : 'RRHH revisará su observación. El recibo queda marcado como observado.'}
          </p>
        </div>
      </main>
    );
  }

  const yaFirmado = Boolean(meta?.firmado) || meta?.estado === 'firmado';

  return (
    <main className="min-h-screen bg-zinc-50 px-4 py-6 text-zinc-900">
      <div className="mx-auto max-w-lg space-y-5">
        <header>
          <p className="text-xs uppercase tracking-wide text-zinc-500">Recibo de pago</p>
          <h1 className="text-xl font-bold">{meta?.empresa || 'Entidad de trabajo'}</h1>
          {meta?.empresa_rif ? <p className="text-sm text-zinc-600">RIF {meta.empresa_rif}</p> : null}
          <p className="mt-1 text-sm text-zinc-600">{meta?.nombre_completo}</p>
          <p className="text-sm text-zinc-500">
            {meta?.obra} · {meta?.semana_inicio} al {meta?.semana_fin}
          </p>
          <p className="mt-2 text-lg font-bold">
            Neto: USD {Number(meta?.neto_usd ?? 0).toFixed(2)} · Bs.{' '}
            {Number(meta?.neto_ves ?? 0).toLocaleString('es-VE', { minimumFractionDigits: 2 })}
          </p>
        </header>

        {error ? <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p> : null}

        {yaFirmado ? (
          <p className="rounded-xl bg-emerald-50 px-3 py-3 text-sm text-emerald-800">
            Este recibo ya fue firmado. Si necesita una copia, pídasela a RRHH.
          </p>
        ) : (
          <>
            <section className="rounded-2xl bg-white p-4 shadow-sm">
              <h2 className="font-semibold">Lea el recibo</h2>
              {meta?.pdf_url ? (
                <>
                  <iframe title="Recibo de pago" src={meta.pdf_url} className="mt-3 h-[70vh] w-full rounded-xl border" />
                  <a
                    href={meta.pdf_url}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-2 inline-block text-sm font-semibold text-orange-700 underline"
                  >
                    Abrir PDF
                  </a>
                </>
              ) : null}
            </section>

            <section className="rounded-2xl bg-white p-4 shadow-sm space-y-3">
              <h2 className="font-semibold">Firma</h2>
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={consentimiento}
                  onChange={(e) => setConsentimiento(e.target.checked)}
                />
                <span>
                  Autorizo el tratamiento de mis datos personales para este recibo de pago y la gestión de la
                  nómina, conforme a la normativa venezolana de protección de datos.
                </span>
              </label>
              <label className="block text-sm">
                Confirme su cédula
                <input
                  className={`${inputClass} mt-1`}
                  value={cedulaConf}
                  onChange={(e) => setCedulaConf(e.target.value)}
                  placeholder={meta?.documento ?? 'V-12345678'}
                  inputMode="text"
                />
              </label>
              <FirmaDigital value={firma} onChange={setFirma} disabled={busy} />
              <button
                type="button"
                disabled={busy || !consentimiento || !firma}
                onClick={() => void firmar()}
                className="w-full rounded-xl bg-orange-600 py-3.5 text-base font-bold text-white disabled:opacity-50"
              >
                {busy ? 'Firmando…' : 'Firmar recibo'}
              </button>
            </section>

            <section className="rounded-2xl bg-white p-4 shadow-sm space-y-3">
              <h2 className="font-semibold">¿No está de acuerdo?</h2>
              <p className="text-xs text-zinc-500">
                Si algún monto no coincide, envíe una observación. El recibo queda marcado como observado y
                RRHH lo revisa. No firme si va a observar.
              </p>
              <textarea
                className={`${inputClass} min-h-[80px]`}
                value={obs}
                onChange={(e) => setObs(e.target.value)}
                placeholder="Ej.: las horas extra del jueves no coinciden con lo trabajado…"
              />
              <button
                type="button"
                disabled={busy || obs.trim().length < 8}
                onClick={() => void observar()}
                className="w-full rounded-xl border border-zinc-300 py-3 text-sm font-semibold disabled:opacity-50"
              >
                Observar recibo
              </button>
            </section>
          </>
        )}
      </div>
    </main>
  );
}
