'use client';

import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import FirmaDigital, { type FirmaDigitalGuardado } from '@/app/registro/components/FirmaDigital';

type Meta = {
  contrato_id: string;
  estado_contrato: string;
  nombre_completo: string;
  documento: string | null;
  datos_trabajador: {
    nombre?: string;
    apellido?: string;
    cedula?: string;
    domicilio?: string;
    estadoCivil?: string;
    nacionalidad?: string;
    sexo?: string;
    email?: string;
    whatsapp?: string;
  } | null;
  pdf_url?: string;
  correccion_mensaje?: string | null;
  obrero_aceptacion_contrato_at?: string | null;
  token_aceptacion_expires_at?: string | null;
};

const inputClass =
  'w-full rounded-xl border border-zinc-300 bg-white px-3 py-3 text-base text-zinc-900';

export default function ContratoLaboralFirmarClient({ contratoId }: { contratoId: string }) {
  const search = useSearchParams();
  const token = (search.get('token') ?? '').trim();
  const [meta, setMeta] = useState<Meta | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [domicilio, setDomicilio] = useState('');
  const [estadoCivil, setEstadoCivil] = useState('');
  const [nacionalidad, setNacionalidad] = useState('');
  const [cedulaConf, setCedulaConf] = useState('');
  const [consentimiento, setConsentimiento] = useState(false);
  const [firma, setFirma] = useState<FirmaDigitalGuardado | null>(null);
  const [corr, setCorr] = useState('');
  const [busy, setBusy] = useState(false);
  const [hecho, setHecho] = useState(false);

  const cargar = useCallback(async () => {
    if (!token) {
      setError('Falta el enlace personal (token).');
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const r = await fetch(
        `/api/registro/contrato-laboral/meta?contrato_id=${encodeURIComponent(contratoId)}&token=${encodeURIComponent(token)}`,
        { cache: 'no-store' },
      );
      const j = (await r.json()) as Meta & { error?: string };
      if (!r.ok) throw new Error(j.error ?? 'No se pudo abrir el contrato');
      setMeta(j);
      setDomicilio(j.datos_trabajador?.domicilio ?? '');
      setEstadoCivil(j.datos_trabajador?.estadoCivil ?? '');
      setNacionalidad(j.datos_trabajador?.nacionalidad ?? '');
      await fetch('/api/registro/contrato-laboral/visto', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contrato_id: contratoId, token }),
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [contratoId, token]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const yaFirmado = Boolean(meta?.obrero_aceptacion_contrato_at) || meta?.estado_contrato === 'firmado_por_trabajador' || meta?.estado_contrato === 'contrafirmado';

  const guardarDatos = async () => {
    setBusy(true);
    try {
      const r = await fetch('/api/registro/contrato-laboral/datos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contrato_id: contratoId,
          token,
          datos: { domicilio, estadoCivil, nacionalidad },
        }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? 'No se guardó');
      await cargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const pedirCorreccion = async () => {
    setBusy(true);
    try {
      const r = await fetch('/api/registro/contrato-laboral/correccion', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contrato_id: contratoId, token, mensaje: corr }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? 'No se envió');
      setHecho(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const firmar = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await fetch('/api/registro/contrato-laboral/firmar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contrato_id: contratoId,
          token,
          firma_png: firma?.dataUrl,
          cedula_confirmacion: cedulaConf,
          consentimiento,
        }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? 'No se pudo firmar');
      setHecho(true);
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
          <h1 className="text-xl font-bold text-zinc-900">Listo</h1>
          <p className="mt-3 text-sm text-zinc-600">
            Recibimos su respuesta. El primer día de trabajo también firmará y estampará huella en el ejemplar impreso.
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-zinc-50 px-4 py-6 text-zinc-900">
      <div className="mx-auto max-w-lg space-y-5">
        <header>
          <p className="text-xs uppercase tracking-wide text-zinc-500">Contrato de trabajo</p>
          <h1 className="text-xl font-bold">Obra determinada</h1>
          <p className="mt-1 text-sm text-zinc-600">{meta?.nombre_completo}</p>
        </header>

        {error ? <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p> : null}

        {yaFirmado ? (
          <p className="rounded-xl bg-emerald-50 px-3 py-3 text-sm text-emerald-800">
            Este contrato ya fue firmado. Si necesita una copia, pídasela a RRHH.
          </p>
        ) : (
          <>
            <section className="rounded-2xl bg-white p-4 shadow-sm">
              <h2 className="font-semibold">Lea el contrato</h2>
              {meta?.pdf_url ? (
                <>
                  <iframe title="Contrato" src={meta.pdf_url} className="mt-3 h-[70vh] w-full rounded-xl border" />
                  <a
                    href={meta.pdf_url}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-2 inline-block text-sm font-semibold text-orange-700 underline"
                  >
                    Abrir contrato en PDF
                  </a>
                </>
              ) : null}
              <p className="mt-2 text-xs text-zinc-500">
                La firma autógrafa y la huella dactilar se recogerán también el primer día de trabajo.
              </p>
            </section>

            <section className="rounded-2xl bg-white p-4 shadow-sm space-y-3">
              <h2 className="font-semibold">Complete o corrija sus datos</h2>
              <label className="block text-sm">
                Domicilio
                <input className={`${inputClass} mt-1`} value={domicilio} onChange={(e) => setDomicilio(e.target.value)} />
              </label>
              <label className="block text-sm">
                Estado civil
                <input className={`${inputClass} mt-1`} value={estadoCivil} onChange={(e) => setEstadoCivil(e.target.value)} />
              </label>
              <label className="block text-sm">
                Nacionalidad
                <input className={`${inputClass} mt-1`} value={nacionalidad} onChange={(e) => setNacionalidad(e.target.value)} />
              </label>
              <button
                type="button"
                disabled={busy}
                onClick={() => void guardarDatos()}
                className="w-full rounded-xl bg-zinc-900 py-3 text-sm font-semibold text-white disabled:opacity-50"
              >
                Guardar datos y actualizar contrato
              </button>
              <label className="block text-sm">
                Pedir corrección a RRHH
                <textarea
                  className={`${inputClass} mt-1 min-h-[80px]`}
                  value={corr}
                  onChange={(e) => setCorr(e.target.value)}
                  placeholder="Ej.: el domicilio está incompleto, el oficio no es el mío…"
                />
              </label>
              <button
                type="button"
                disabled={busy || corr.trim().length < 8}
                onClick={() => void pedirCorreccion()}
                className="w-full rounded-xl border border-zinc-300 py-3 text-sm font-semibold disabled:opacity-50"
              >
                Enviar solicitud de corrección
              </button>
            </section>

            <section className="rounded-2xl bg-white p-4 shadow-sm space-y-3">
              <h2 className="font-semibold">Firma</h2>
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" className="mt-1" checked={consentimiento} onChange={(e) => setConsentimiento(e.target.checked)} />
                <span>
                  Autorizo el tratamiento de mis datos personales para este contrato de trabajo y la gestión de la obra,
                  conforme a la normativa venezolana de protección de datos.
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
                {busy ? 'Firmando…' : 'Firmar contrato'}
              </button>
            </section>
          </>
        )}
      </div>
    </main>
  );
}
