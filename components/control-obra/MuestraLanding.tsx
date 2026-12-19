'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Camera, Check, Ruler } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { codigoPartidaSeguro, disciplinaDesdeCodigo, normalizarUnidadPartida } from '@/lib/control-obra/disciplinaPartida';
import { UNIDADES_PARTIDA, type UnidadPartidaObra } from '@/lib/control-obra/tipos';
import { friendlyStorageError } from '@/lib/supabase/friendlyStorageError';

const BUCKET = 'muestra-control-obra';

type Linea = {
  codigo: string;
  descripcion: string;
  unidad: UnidadPartidaObra;
  cantidad: string;
  precio: string;
};

const VACIA: Linea = { codigo: '', descripcion: '', unidad: 'UND', cantidad: '', precio: '' };

export default function MuestraLanding() {
  const [nombre, setNombre] = useState('');
  const [telefono, setTelefono] = useState('');
  const [email, setEmail] = useState('');
  const [proyecto, setProyecto] = useState('');
  const [ubicacion, setUbicacion] = useState('');
  const [notas, setNotas] = useState('');
  const [foto, setFoto] = useState<File | null>(null);
  const [lineas, setLineas] = useState<Linea[]>([{ ...VACIA }, { ...VACIA }, { ...VACIA }]);
  const [enviando, setEnviando] = useState(false);
  const [ok, setOk] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function enviar() {
    setError(null);
    if (nombre.trim().length < 2 || proyecto.trim().length < 2) {
      setError('Indique su nombre y el de la obra.');
      return;
    }
    const partidas = lineas
      .map((l, i) => ({
        codigo: codigoPartidaSeguro(l.codigo, i),
        descripcion: l.descripcion.trim(),
        unidad: normalizarUnidadPartida(l.unidad),
        cantidad_contratada: Number(String(l.cantidad).replace(',', '.')) || 0,
        precio_unitario: Number(String(l.precio).replace(',', '.')) || 0,
        disciplina: disciplinaDesdeCodigo(l.codigo),
      }))
      .filter((p) => p.descripcion);
    if (!foto && partidas.length < 2) {
      setError('Suba una foto de la valuación o pegue al menos 2 partidas.');
      return;
    }
    setEnviando(true);
    try {
      const supabase = createClient();
      const id = crypto.randomUUID();
      let fotoPath: string | null = null;
      if (foto) {
        const ext = (foto.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
        fotoPath = `solicitudes/${id}/hoja.${ext}`;
        const { error: up } = await supabase.storage.from(BUCKET).upload(fotoPath, foto, {
          upsert: false,
          contentType: foto.type || 'image/jpeg',
        });
        if (up) throw new Error(friendlyStorageError(BUCKET, up.message));
      }
      const { error: ins } = await supabase.from('control_obra_muestra_solicitudes').insert({
        id,
        nombre_contacto: nombre.trim(),
        telefono: telefono.trim(),
        email: email.trim(),
        nombre_proyecto: proyecto.trim(),
        ubicacion: ubicacion.trim(),
        notas: notas.trim(),
        foto_storage_path: fotoPath,
        partidas,
        estado: 'pendiente',
      });
      if (ins) throw new Error(ins.message);
      setOk(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo enviar. Intente de nuevo.');
    } finally {
      setEnviando(false);
    }
  }

  if (ok) {
    return (
      <main className="mx-auto flex min-h-[100dvh] max-w-lg flex-col justify-center px-5 py-10 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--ios-green)]/20 text-[var(--ios-green)]">
          <Check className="h-6 w-6" />
        </div>
        <h1 className="mt-4 text-xl font-bold">Solicitud recibida</h1>
        <p className="mt-2 text-[14px] leading-relaxed text-[var(--label-secondary)]">
          Armaremos una muestra interactiva de su valuación y le enviaremos el enlace. Sin costo y sin compromiso.
        </p>
        <Link href="/control-obra/demo" className="mt-6 text-[13px] font-medium text-[var(--ios-blue)]">
          Ver una demo ahora
        </Link>
      </main>
    );
  }

  return (
    <div className="min-h-[100dvh] bg-[var(--bg-primary)] text-[var(--label-primary)]">
      <header className="border-b border-[var(--separator)] px-4 py-4">
        <div className="mx-auto flex max-w-lg items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-casa-inteligente.png" alt="" className="h-8 w-8 rounded-md object-cover" />
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-widest text-[var(--label-tertiary)]">
              Casa Inteligente
            </p>
            <p className="truncate text-sm font-bold">Muestra sin costo</p>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-lg px-4 py-8">
        <p className="text-[12px] font-semibold text-[var(--ios-blue)]">Ejecución y Control de Obra</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight">Vea su valuación en un tablero interactivo</h1>
        <p className="mt-3 text-[14px] leading-relaxed text-[var(--label-secondary)]">
          Suba una foto de su hoja o pegue 2–3 partidas. Le devolvemos una muestra con avance, saldo y valuación neta
          (retención + anticipo).
        </p>
        <div className="mt-4 flex gap-3 text-[12px] text-[var(--label-secondary)]">
          <span className="inline-flex items-center gap-1">
            <Camera className="h-3.5 w-3.5" /> Foto de la hoja
          </span>
          <span className="inline-flex items-center gap-1">
            <Ruler className="h-3.5 w-3.5" /> 2–3 partidas
          </span>
        </div>

        <form
          className="mt-6 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void enviar();
          }}
        >
          <input
            required
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            placeholder="Su nombre"
            className="h-11 w-full rounded-xl border border-[var(--separator)] bg-[var(--bg-secondary)] px-3 text-[15px]"
          />
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              value={telefono}
              onChange={(e) => setTelefono(e.target.value)}
              placeholder="Teléfono"
              className="h-11 w-full rounded-xl border border-[var(--separator)] bg-[var(--bg-secondary)] px-3 text-[15px]"
            />
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Correo"
              className="h-11 w-full rounded-xl border border-[var(--separator)] bg-[var(--bg-secondary)] px-3 text-[15px]"
            />
          </div>
          <input
            required
            value={proyecto}
            onChange={(e) => setProyecto(e.target.value)}
            placeholder="Nombre de la obra / proyecto"
            className="h-11 w-full rounded-xl border border-[var(--separator)] bg-[var(--bg-secondary)] px-3 text-[15px]"
          />
          <input
            value={ubicacion}
            onChange={(e) => setUbicacion(e.target.value)}
            placeholder="Ubicación (opcional)"
            className="h-11 w-full rounded-xl border border-[var(--separator)] bg-[var(--bg-secondary)] px-3 text-[15px]"
          />
          <label className="flex h-11 cursor-pointer items-center justify-center rounded-xl border border-dashed border-[var(--separator)] bg-[var(--bg-secondary)] text-[13px] text-[var(--ios-blue)]">
            {foto ? foto.name : 'Subir foto de la valuación'}
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => setFoto(e.target.files?.[0] ?? null)}
            />
          </label>
          <p className="text-[12px] font-medium">O pegue 2–3 partidas</p>
          {lineas.map((l, i) => (
            <div key={i} className="rounded-xl border border-[var(--separator)] p-2">
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  value={l.codigo}
                  onChange={(e) => {
                    const next = lineas.slice();
                    next[i] = { ...l, codigo: e.target.value };
                    setLineas(next);
                  }}
                  placeholder="Código (CAM-01)"
                  className="h-9 rounded-lg bg-[var(--bg-secondary)] px-2 text-[13px]"
                />
                <select
                  value={l.unidad}
                  onChange={(e) => {
                    const next = lineas.slice();
                    next[i] = { ...l, unidad: e.target.value as UnidadPartidaObra };
                    setLineas(next);
                  }}
                  className="h-9 rounded-lg bg-[var(--bg-secondary)] px-2 text-[13px]"
                >
                  {UNIDADES_PARTIDA.map((u) => (
                    <option key={u}>{u}</option>
                  ))}
                </select>
              </div>
              <input
                value={l.descripcion}
                onChange={(e) => {
                  const next = lineas.slice();
                  next[i] = { ...l, descripcion: e.target.value };
                  setLineas(next);
                }}
                placeholder="Descripción"
                className="mt-1.5 h-9 w-full rounded-lg bg-[var(--bg-secondary)] px-2 text-[13px]"
              />
              <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                <input
                  inputMode="decimal"
                  value={l.cantidad}
                  onChange={(e) => {
                    const next = lineas.slice();
                    next[i] = { ...l, cantidad: e.target.value };
                    setLineas(next);
                  }}
                  placeholder="Cantidad"
                  className="h-9 rounded-lg bg-[var(--bg-secondary)] px-2 text-[13px]"
                />
                <input
                  inputMode="decimal"
                  value={l.precio}
                  onChange={(e) => {
                    const next = lineas.slice();
                    next[i] = { ...l, precio: e.target.value };
                    setLineas(next);
                  }}
                  placeholder="P.U. USD"
                  className="h-9 rounded-lg bg-[var(--bg-secondary)] px-2 text-[13px]"
                />
              </div>
            </div>
          ))}
          <textarea
            value={notas}
            onChange={(e) => setNotas(e.target.value)}
            placeholder="Notas (opcional)"
            rows={3}
            className="w-full rounded-xl border border-[var(--separator)] bg-[var(--bg-secondary)] px-3 py-2 text-[14px]"
          />
          {error ? <p className="text-[13px] text-[var(--ios-red)]">{error}</p> : null}
          <button
            type="submit"
            disabled={enviando}
            className="h-12 w-full rounded-xl bg-[var(--ios-blue)] text-[15px] font-semibold text-white disabled:opacity-60"
          >
            {enviando ? 'Enviando…' : 'Pedir muestra gratis'}
          </button>
        </form>
        <p className="mt-6 text-center text-[12px] text-[var(--label-tertiary)]">
          ¿Ya tiene enlace?{' '}
          <Link href="/control-obra/demo" className="text-[var(--ios-blue)]">
            Ver demo
          </Link>
        </p>
      </main>
    </div>
  );
}
