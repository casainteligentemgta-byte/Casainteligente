'use client';

import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import FirmaDigital, { type FirmaDigitalGuardado } from '@/app/registro/components/FirmaDigital';

type Linea = { codigo: string; concepto: string; usd: number; ves: number; detalle?: string };

type Meta = {
  liquidacion_id: string;
  estado: string;
  estado_firma: string;
  nombre_completo: string;
  documento: string;
  empresa: string;
  empresa_rif: string;
  modalidad: 'ley' | 'paquete' | 'convencion';
  modalidad_etiqueta: string;
  fecha_inicio: string;
  fecha_fin: string;
  lineas: Linea[];
  leyenda: string;
  total_usd: number;
  total_ves: number;
  tasa_bcv: number;
  tasa_bcv_fecha: string | null;
  pdf_url?: string;
  firmado?: boolean;
  observacion_nota?: string | null;
};

const inputClass = 'w-full rounded-xl border border-zinc-300 bg-white px-3 py-3 text-base text-zinc-900';
const usd = (n: number) => 'USD ' + Number(n ?? 0).toFixed(2);
const ves = (n: number) =>
  'Bs. ' + Number(n ?? 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fecha = (iso: string | null | undefined) => {
  if (!iso) return '—';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return d + '/' + m + '/' + y;
};

export default function LiquidacionFirmarClient({ liquidacionId }: { liquidacionId: string }) {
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
      const q = 'liquidacion_id=' + encodeURIComponent(liquidacionId) + '&token=' + encodeURIComponent(token);
      const r = await fetch('/api/registro/liquidacion/meta?' + q, { cache: 'no-store' });
      const j = (await r.json()) as Meta & { error?: string };
      if (!r.ok) throw new Error(j.error ?? 'No se pudo abrir la liquidación');
      setMeta(j);
      await fetch('/api/registro/liquidacion/visto', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ liquidacion_id: liquidacionId, token }),
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [liquidacionId, token]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const firmar = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await fetch('/api/registro/liquidacion/firmar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          liquidacion_id: liquidacionId,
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
      const r = await fetch('/api/registro/liquidacion/observar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ liquidacion_id: liquidacionId, token, nota: obs }),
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
            {hecho === 'firmado' ? 'Liquidación firmada' : 'Observación enviada'}
          </h1>
          <p className="mt-3 text-sm text-zinc-600">
            {hecho === 'firmado'
              ? 'Recibimos su firma. RRHH conserva el PDF firmado.'
              : 'RRHH revisará su observación. La liquidación queda marcada como observada.'}
          </p>
        </div>
      </main>
    );
  }

  const yaFirmado = Boolean(meta?.firmado);

  return (
    <main className="min-h-screen bg-zinc-50 px-4 py-6 text-zinc-900">
      <div className="mx-auto max-w-lg space-y-5">
        <header>
          <p className="text-xs uppercase tracking-wide text-zinc-500">
            {meta?.modalidad === 'paquete' ? 'Liquidación por paquete' : meta?.modalidad === 'convencion' ? 'Liquidación por convención colectiva' : 'Liquidación'}
          </p>
          <h1 className="text-xl font-bold">{meta?.empresa || 'Entidad de trabajo'}</h1>
          {meta?.empresa_rif ? <p className="text-sm text-zinc-600">RIF {meta.empresa_rif}</p> : null}
          <p className="mt-1 text-sm text-zinc-600">{meta?.nombre_completo}</p>
          <p className="text-sm text-zinc-500">
            Del {fecha(meta?.fecha_inicio)} al {fecha(meta?.fecha_fin)}
          </p>
        </header>

        <section className="rounded-2xl bg-white p-4 shadow-sm">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-[11px] uppercase text-zinc-500">
                <th className="py-1">Concepto</th>
                <th className="py-1 text-right">USD</th>
                <th className="py-1 text-right">Bs.</th>
              </tr>
            </thead>
            <tbody>
              {(meta?.lineas ?? []).map((l, i) => (
                <tr key={l.codigo + i} className="border-t border-zinc-100 align-top">
                  <td className="py-1.5 pr-2">
                    {l.concepto}
                    {l.detalle ? <span className="block text-[11px] text-zinc-500">{l.detalle}</span> : null}
                  </td>
                  <td className="py-1.5 text-right tabular-nums">{Number(l.usd).toFixed(2)}</td>
                  <td className="py-1.5 text-right tabular-nums">
                    {Number(l.ves).toLocaleString('es-VE', { minimumFractionDigits: 2 })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-lg font-bold">
            Total: {usd(meta?.total_usd ?? 0)} · {ves(meta?.total_ves ?? 0)}
          </p>
          <p className="text-xs text-zinc-500">
            Tasa BCV {Number(meta?.tasa_bcv ?? 0).toFixed(4)} Bs/USD
            {meta?.tasa_bcv_fecha ? ' · ' + fecha(meta.tasa_bcv_fecha) : ''}
          </p>
          {meta?.leyenda ? (
            <p className="mt-3 rounded-xl border border-zinc-300 bg-zinc-50 p-3 text-sm font-semibold">{meta.leyenda}</p>
          ) : null}
          {meta?.pdf_url ? (
            <a href={meta.pdf_url} target="_blank" rel="noreferrer" className="mt-3 inline-block text-sm font-semibold text-orange-700 underline">
              Abrir PDF
            </a>
          ) : null}
        </section>

        {error ? <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p> : null}

        {yaFirmado ? (
          <p className="rounded-xl bg-emerald-50 px-3 py-3 text-sm text-emerald-800">
            Esta liquidación ya fue firmada. Si necesita una copia, pídasela a RRHH.
          </p>
        ) : (
          <>
            <section className="space-y-3 rounded-2xl bg-white p-4 shadow-sm">
              <h2 className="font-semibold">Firma</h2>
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={consentimiento}
                  onChange={(e) => setConsentimiento(e.target.checked)}
                />
                <span>
                  Autorizo el tratamiento de mis datos personales para esta liquidación y la gestión de la nómina,
                  conforme a la normativa venezolana de protección de datos.
                </span>
              </label>
              <label className="block text-sm">
                Confirme su cédula
                <input
                  className={inputClass + ' mt-1'}
                  value={cedulaConf}
                  onChange={(e) => setCedulaConf(e.target.value)}
                  placeholder="V-12345678"
                />
              </label>
              <FirmaDigital value={firma} onChange={setFirma} disabled={busy} />
              <button
                type="button"
                disabled={busy || !consentimiento || !firma}
                onClick={() => void firmar()}
                className="w-full rounded-xl bg-orange-600 py-3.5 text-base font-bold text-white disabled:opacity-50"
              >
                {busy ? 'Firmando…' : 'Firmar liquidación'}
              </button>
            </section>

            <section className="space-y-3 rounded-2xl bg-white p-4 shadow-sm">
              <h2 className="font-semibold">¿No está de acuerdo?</h2>
              <p className="text-xs text-zinc-500">
                Si algún monto no coincide, envíe una observación. RRHH la revisa. No firme si va a observar.
              </p>
              <textarea
                className={inputClass + ' min-h-[80px]'}
                value={obs}
                onChange={(e) => setObs(e.target.value)}
                placeholder="Explique qué monto no coincide…"
              />
              <button
                type="button"
                disabled={busy || obs.trim().length < 3}
                onClick={() => void observar()}
                className="w-full rounded-xl border border-zinc-300 py-3 text-sm font-semibold disabled:opacity-50"
              >
                Observar liquidación
              </button>
            </section>
          </>
        )}
      </div>
    </main>
  );
}
