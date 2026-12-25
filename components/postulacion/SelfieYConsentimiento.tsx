'use client';

/** Selfie obligatoria (cámara frontal) y autorización de uso de la imagen facial para asistencia. */

import { useRef, useState } from 'react';
import { card } from './FormatosHojaVida';

export const TEXTO_CONSENTIMIENTO_BIOMETRICO =
  'Autorizo a la empresa a usar mi imagen facial (selfie) como referencia para el control de asistencia, incluidas las horas extras, mediante reconocimiento facial. Entiendo que es un dato biométrico y que se guarda de forma privada.';

export function SelfieYConsentimiento({ token, selfie, setSelfie, consentimiento, setConsentimiento }: {
  token: string;
  selfie: { path: string; nombre: string } | null;
  setSelfie: (s: { path: string; nombre: string } | null) => void;
  consentimiento: boolean;
  setConsentimiento: (v: boolean) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [subiendo, setSubiendo] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const tomar = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setSubiendo(true);
    try {
      setPreview(URL.createObjectURL(file));
      const fd = new FormData();
      fd.append('archivo', file);
      fd.append('tipo', 'selfie');
      const r = await fetch('/api/postulacion/' + encodeURIComponent(token) + '/archivo', { method: 'POST', body: fd });
      const j = await r.json();
      if (!r.ok) {
        setError(j.error ?? 'No se pudo guardar la selfie.');
        setSelfie(null);
        return;
      }
      setSelfie({ path: j.archivo.path, nombre: j.archivo.nombre });
    } catch {
      setError('No hay conexión. Intenta tomar la selfie de nuevo.');
      setSelfie(null);
    } finally {
      setSubiendo(false);
    }
  };

  return (
    <section className={card + ' space-y-3'}>
      <h2 className="text-lg font-bold text-zinc-900">Selfie para el control de asistencia *</h2>
      <p className="text-sm text-zinc-600">Tómate una foto de frente, con buena luz y sin lentes oscuros ni gorra. Se usará como referencia para marcar tu asistencia con reconocimiento facial.</p>
      <input ref={input} type="file" accept="image/*" capture="user" className="hidden" onChange={(e) => void tomar(e.target.files?.[0])} />
      <div className="flex flex-wrap items-center gap-3">
        {preview ? <img src={preview} alt="Selfie" className="h-32 w-32 rounded-xl object-cover" /> : <div className="flex h-32 w-32 items-center justify-center rounded-xl bg-zinc-100 text-4xl">🤳</div>}
        <button type="button" onClick={() => input.current?.click()} disabled={subiendo} className="inline-flex min-h-[3rem] items-center rounded-xl bg-sky-600 px-4 text-base font-bold text-white disabled:opacity-50">
          {subiendo ? 'Guardando…' : selfie ? 'Tomar otra selfie' : 'Tomar selfie'}
        </button>
      </div>
      {selfie ? <p className="text-sm text-emerald-700">✓ Selfie guardada.</p> : null}
      {error ? <p className="text-sm text-rose-700">{error}</p> : null}
      <label className="flex items-start gap-3 rounded-xl border border-zinc-200 p-3 text-sm text-zinc-800">
        <input type="checkbox" className="mt-1 h-5 w-5" checked={consentimiento} onChange={(e) => setConsentimiento(e.target.checked)} />
        <span>{TEXTO_CONSENTIMIENTO_BIOMETRICO} *</span>
      </label>
    </section>
  );
}
