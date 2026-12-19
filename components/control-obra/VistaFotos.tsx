'use client';

import { useMemo, useState } from 'react';
import type { FotoMedicion, MedicionControl, PartidaControl } from '@/lib/control-obra/tipos';
import { formatCantidad } from '@/lib/control-obra/calcularAvance';

type Props = {
  readOnly?: boolean;
  mediciones: MedicionControl[];
  partidas: PartidaControl[];
  fotos: FotoMedicion[];
  onSubir?: (args: { medicionId: string; file: File; comentario: string }) => Promise<void>;
};

export default function VistaFotos({ readOnly, mediciones, partidas, fotos, onSubir }: Props) {
  const conId = useMemo(() => mediciones.filter((m) => m.id), [mediciones]);
  const [medicionId, setMedicionId] = useState(conId[0]?.id ?? '');
  const [comentario, setComentario] = useState('');
  const [aviso, setAviso] = useState<string | null>(null);
  const [subiendo, setSubiendo] = useState(false);
  const porId = useMemo(() => new Map(partidas.map((p) => [p.id, p])), [partidas]);

  return (
    <div className="space-y-3">
      <section className="rounded-2xl border border-[var(--glass-border)] bg-[var(--bg-secondary)] p-3">
        <h2 className="text-sm font-semibold">Fotos de medición</h2>
        <p className="mt-1 text-[12px] leading-snug text-[var(--label-secondary)]">
          Evidencia de campo. El archivo va al bucket privado fotos-medicion.
        </p>
        {readOnly ? (
          <p className="mt-2 text-[11px] text-[var(--label-tertiary)]">Vista de solo lectura.</p>
        ) : (
          <div className="mt-3 space-y-2">
            <label className="block text-[10px] uppercase tracking-wide text-[var(--label-tertiary)]">
              Medición
              <select
                value={medicionId}
                onChange={(e) => setMedicionId(e.target.value)}
                className="mt-1 h-9 w-full min-w-0 rounded-xl border border-[var(--separator)] bg-[var(--bg-tertiary)] px-2 text-[13px]"
              >
                <option value="">Seleccione una medición sincronizada</option>
                {conId.map((m) => {
                  const p = porId.get(m.partida_id);
                  return (
                    <option key={m.id} value={m.id}>
                      {m.fecha} · {p?.codigo ?? 'partida'} · {formatCantidad(m.cantidad_medida, p?.unidad)}
                    </option>
                  );
                })}
              </select>
            </label>
            <input
              value={comentario}
              onChange={(e) => setComentario(e.target.value)}
              placeholder="Comentario (opcional)"
              className="h-9 w-full min-w-0 rounded-xl border border-[var(--separator)] bg-[var(--bg-tertiary)] px-3 text-[13px] outline-none"
            />
            <label className="inline-flex h-9 cursor-pointer items-center rounded-xl bg-[var(--ios-blue)] px-3 text-[13px] font-semibold text-white">
              {subiendo ? 'Subiendo…' : 'Adjuntar foto'}
              <input
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                disabled={subiendo || !medicionId || !onSubir}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file || !medicionId || !onSubir) return;
                  setSubiendo(true);
                  void onSubir({ medicionId, file, comentario })
                    .then(() => {
                      setComentario('');
                      setAviso('Foto guardada.');
                    })
                    .catch((err: unknown) => {
                      setAviso(err instanceof Error ? err.message : 'No se pudo subir.');
                    })
                    .finally(() => setSubiendo(false));
                }}
              />
            </label>
            {conId.length === 0 ? (
              <p className="text-[11px] text-[var(--label-tertiary)]">
                Primero registre y sincronice una medición. Luego adjunte la foto.
              </p>
            ) : null}
            {aviso ? <p className="text-[11px] text-[var(--ios-teal)]">{aviso}</p> : null}
          </div>
        )}
      </section>

      <section className="grid grid-cols-2 gap-2">
        {fotos.length === 0 ? (
          <p className="col-span-2 text-[12px] text-[var(--label-tertiary)]">Sin fotos todavía.</p>
        ) : (
          fotos.map((f) => (
            <figure
              key={f.id}
              className="min-w-0 overflow-hidden rounded-xl border border-[var(--glass-border)] bg-[var(--bg-secondary)]"
            >
              {f.url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={f.url} alt={f.comentario || 'Foto de medición'} className="h-28 w-full object-cover" />
              ) : (
                <div className="flex h-28 items-center justify-center text-[11px] text-[var(--label-tertiary)]">
                  Sin vista previa
                </div>
              )}
              <figcaption className="truncate px-2 py-1.5 text-[10px] text-[var(--label-secondary)]">
                {f.comentario || 'Sin comentario'}
              </figcaption>
            </figure>
          ))
        )}
      </section>
    </div>
  );
}
