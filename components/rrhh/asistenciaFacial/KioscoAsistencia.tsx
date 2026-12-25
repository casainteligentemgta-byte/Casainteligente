'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  abrirCamara,
  capturaJpeg,
  cargarHuman,
  leerRostro,
  retoCumplido,
  similitudLocal,
  type Reto,
} from '@/lib/rrhh/asistenciaFacial/clienteRostro';
import {
  encolar,
  guardarDatos,
  leerCola,
  leerDatos,
  quitarDeCola,
  ubicacion,
  uuid,
  type DatosKiosco,
  type MarcaCola,
} from '@/lib/rrhh/asistenciaFacial/kioscoOffline';

type Fase = 'inicio' | 'cargando' | 'listo' | 'buscando' | 'reto' | 'resultado' | 'pin' | 'error';

type Resultado = { ok: boolean; texto: string; detalle?: string };

export default function KioscoAsistencia({ token }: { token: string }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [fase, setFase] = useState<Fase>('inicio');
  const [datos, setDatos] = useState<DatosKiosco | null>(null);
  const [mensaje, setMensaje] = useState('');
  const [reto, setReto] = useState<Reto>('parpadeo');
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [pendientes, setPendientes] = useState(0);
  const [online, setOnline] = useState(true);
  const [hora, setHora] = useState('');
  const [tipo, setTipo] = useState<'auto' | 'entrada' | 'salida'>('auto');
  const [cedula, setCedula] = useState('');
  const [pin, setPin] = useState('');
  const cancelar = useRef(false);

  const actualizarPendientes = useCallback(async () => {
    try {
      setPendientes((await leerCola(token)).length);
    } catch {
      /* IndexedDB no disponible */
    }
  }, [token]);

  const sincronizar = useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    let cola: MarcaCola[] = [];
    try {
      cola = await leerCola(token);
    } catch {
      return;
    }
    if (!cola.length) return;
    try {
      const res = await fetch(`/api/asistencia/kiosco/${encodeURIComponent(token)}/marcar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ marcas: cola.map((m) => ({ ...m, sin_conexion: true })) }),
      });
      if (res.status === 404) return;
      const j = (await res.json()) as { resultados?: Array<{ client_uuid: string; ok: boolean; error?: string }> };
      const listos = (j.resultados ?? [])
        .filter((r) => r.ok || (r.error && !/migraci/i.test(r.error)))
        .map((r) => r.client_uuid);
      await quitarDeCola(listos);
    } catch {
      /* sigue sin conexión */
    }
    await actualizarPendientes();
  }, [token, actualizarPendientes]);

  const cargarDatos = useCallback(async () => {
    try {
      const res = await fetch(`/api/asistencia/kiosco/${encodeURIComponent(token)}`, { cache: 'no-store' });
      if (res.status === 404) {
        setMensaje('Este kiosco no es válido o fue desactivado.');
        setFase('error');
        return null;
      }
      const j = (await res.json()) as DatosKiosco & { error?: string; hint?: string };
      if (!res.ok) throw new Error(j.hint || j.error || 'Error');
      setDatos(j);
      await guardarDatos(token, j).catch(() => undefined);
      return j;
    } catch {
      const local = await leerDatos(token).catch(() => null);
      if (local) {
        setDatos(local);
        return local;
      }
      setMensaje('Sin conexión y sin datos guardados. Conecte el kiosco a internet la primera vez.');
      setFase('error');
      return null;
    }
  }, [token]);

  useEffect(() => {
    setOnline(navigator.onLine);
    const on = () => {
      setOnline(true);
      void sincronizar();
    };
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    const reloj = setInterval(() => {
      setHora(new Date().toLocaleTimeString('es-VE', { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    }, 1000);
    const sync = setInterval(() => void sincronizar(), 30_000);
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/asistencia-kiosco/sw.js').catch(() => undefined);
    }
    void actualizarPendientes();
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
      clearInterval(reloj);
      clearInterval(sync);
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, [sincronizar, actualizarPendientes]);

  const iniciar = async () => {
    setFase('cargando');
    setMensaje('Cargando cámara y modelos de reconocimiento…');
    const d = await cargarDatos();
    if (!d) return;
    try {
      if (videoRef.current) streamRef.current = await abrirCamara(videoRef.current);
      await cargarHuman();
      setFase('listo');
      setMensaje('');
      void sincronizar();
    } catch (e) {
      setMensaje(
        e instanceof Error && /model|fetch|network/i.test(e.message)
          ? 'No se pudieron cargar los modelos de reconocimiento. Revise la conexión.'
          : 'No se pudo abrir la cámara. Permita el acceso a la cámara.',
      );
      setFase('error');
    }
  };

  const enviar = async (m: MarcaCola): Promise<Resultado & { tipo?: string }> => {
    const gps = await ubicacion();
    const marca = { ...m, ...gps };
    if (!navigator.onLine) {
      await encolar(token, { ...marca, sin_conexion: true });
      await actualizarPendientes();
      return { ok: true, texto: 'Marcación guardada sin conexión', detalle: 'Se enviará cuando vuelva internet.' };
    }
    try {
      const res = await fetch(`/api/asistencia/kiosco/${encodeURIComponent(token)}/marcar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(marca),
      });
      const j = (await res.json()) as { resultados?: Array<{ ok: boolean; error?: string; tipo?: string; nombre?: string; requiere_revision?: boolean }> };
      const r = j.resultados?.[0];
      if (!res.ok || !r?.ok) return { ok: false, texto: r?.error || 'No se pudo registrar' };
      const t = r.tipo === 'salida' ? 'Salida' : 'Entrada';
      return {
        ok: true,
        texto: `${t} registrada`,
        detalle: `${r.nombre ?? m.nombre ?? ''}${r.requiere_revision ? ' · pendiente de revisión por RRHH' : ''}`,
        tipo: r.tipo,
      };
    } catch {
      await encolar(token, { ...marca, sin_conexion: true });
      await actualizarPendientes();
      return { ok: true, texto: 'Marcación guardada sin conexión', detalle: 'Se enviará cuando vuelva internet.' };
    }
  };

  const marcarRostro = async () => {
    const video = videoRef.current;
    if (!video || !datos) return;
    cancelar.current = false;
    setResultado(null);
    setFase('buscando');
    setMensaje('Mire a la cámara…');

    const candidatos = datos.trabajadores.filter((t) => Array.isArray(t.embedding) && t.embedding!.length);
    if (!candidatos.length) {
      setResultado({ ok: false, texto: 'No hay rostros registrados en esta obra', detalle: 'Use cédula y PIN o avise a RRHH.' });
      setFase('resultado');
      return;
    }

    const retoElegido: Reto = Math.random() < 0.5 ? 'parpadeo' : 'girar';
    setReto(retoElegido);
    let yawInicial: number | null = null;
    let vivacidad = !datos.config.exigir_vivacidad;
    let embedding: number[] | null = null;
    const limite = Date.now() + 12_000;
    let pidioReto = false;

    while (Date.now() < limite && !cancelar.current) {
      const l = await leerRostro(video);
      if (l.rostros > 1) {
        setMensaje('Debe haber una sola persona frente a la cámara');
      } else if (l.embedding) {
        if (yawInicial == null && l.yaw != null) yawInicial = l.yaw;
        const antispoof = (l.real == null || l.real >= 0.4) && (l.live == null || l.live >= 0.4);
        if (!vivacidad) {
          if (!pidioReto) {
            pidioReto = true;
            setFase('reto');
          }
          setMensaje(retoElegido === 'parpadeo' ? 'Parpadee' : 'Gire un poco la cabeza a un lado');
          if (retoCumplido(retoElegido, l.gestos, yawInicial, l.yaw) && antispoof) vivacidad = true;
        }
        if (vivacidad && antispoof && l.rostros === 1) {
          embedding = l.embedding;
          break;
        }
      } else {
        setMensaje('Mire a la cámara…');
      }
      await new Promise((r) => setTimeout(r, 150));
    }
    if (cancelar.current) {
      setFase('listo');
      return;
    }
    if (!embedding) {
      setResultado({
        ok: false,
        texto: vivacidad ? 'No se detectó un rostro válido' : 'No se confirmó que sea una persona real',
        detalle: 'Intente de nuevo o use cédula y PIN.',
      });
      setFase('resultado');
      return;
    }

    let mejor: { id: string; nombre: string; s: number } | null = null;
    let segundo = 0;
    for (const c of candidatos) {
      const s = similitudLocal(embedding, c.embedding!);
      if (!mejor || s > mejor.s) {
        if (mejor) segundo = Math.max(segundo, mejor.s);
        mejor = { id: c.id, nombre: c.nombre, s };
      } else {
        segundo = Math.max(segundo, s);
      }
    }
    const aceptado =
      mejor && mejor.s >= datos.config.umbral && !(segundo >= datos.config.umbral && mejor.s - segundo < datos.config.margen);
    if (!aceptado || !mejor) {
      setResultado({ ok: false, texto: 'Rostro no reconocido', detalle: 'Intente de nuevo o use cédula y PIN.' });
      setFase('resultado');
      return;
    }
    const foto = capturaJpeg(video) ?? undefined;
    const r = await enviar({
      client_uuid: uuid(),
      metodo: 'facial',
      tipo,
      marcado_en: new Date().toISOString(),
      empleado_id: mejor.id,
      embedding,
      vivacidad_ok: vivacidad,
      foto,
      nombre: mejor.nombre,
    });
    setResultado(r.ok ? r : { ...r, detalle: r.detalle ?? mejor.nombre });
    setFase('resultado');
  };

  const marcarPin = async () => {
    const video = videoRef.current;
    const foto = video ? capturaJpeg(video) ?? undefined : undefined;
    const r = await enviar({
      client_uuid: uuid(),
      metodo: 'pin_cedula',
      tipo,
      marcado_en: new Date().toISOString(),
      cedula,
      pin,
      foto,
    });
    setPin('');
    setResultado(r);
    setFase('resultado');
  };

  useEffect(() => {
    if (fase !== 'resultado') return;
    const t = setTimeout(() => {
      setResultado(null);
      setTipo('auto');
      setFase('listo');
    }, 4000);
    return () => clearTimeout(t);
  }, [fase]);

  const conRostro = datos?.trabajadores.filter((t) => t.embedding).length ?? 0;

  return (
    <main className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col items-center p-4">
      <header className="w-full max-w-xl flex items-center justify-between text-sm text-zinc-400">
        <div>
          <p className="text-lg font-semibold text-zinc-100">{datos?.obra.nombre ?? 'Asistencia en obra'}</p>
          <p>{datos?.kiosco.nombre ?? 'Kiosco de asistencia'}</p>
        </div>
        <div className="text-right">
          <p className="text-2xl tabular-nums text-zinc-100">{hora}</p>
          <p>
            {online ? 'En línea' : 'Sin conexión'}
            {pendientes ? ` · ${pendientes} por enviar` : ''}
          </p>
        </div>
      </header>

      <div className="relative mt-4 w-full max-w-xl aspect-[3/4] sm:aspect-[4/3] overflow-hidden rounded-2xl bg-black border border-zinc-800">
        <video ref={videoRef} className="h-full w-full object-cover -scale-x-100" playsInline muted />
        {fase !== 'listo' && fase !== 'buscando' && fase !== 'reto' && fase !== 'pin' ? (
          <div className="absolute inset-0 flex items-center justify-center bg-zinc-950/70 p-6 text-center">
            {fase === 'inicio' ? (
              <button onClick={() => void iniciar()} className="rounded-xl bg-emerald-600 px-8 py-4 text-xl font-semibold">
                Iniciar kiosco
              </button>
            ) : null}
            {fase === 'cargando' ? <p>{mensaje}</p> : null}
            {fase === 'error' ? (
              <div>
                <p className="text-rose-300">{mensaje}</p>
                <button onClick={() => void iniciar()} className="mt-4 rounded-lg border border-zinc-600 px-4 py-2">
                  Reintentar
                </button>
              </div>
            ) : null}
            {fase === 'resultado' && resultado ? (
              <div>
                <p className={`text-3xl font-bold ${resultado.ok ? 'text-emerald-400' : 'text-rose-400'}`}>{resultado.texto}</p>
                {resultado.detalle ? <p className="mt-2 text-lg text-zinc-300">{resultado.detalle}</p> : null}
              </div>
            ) : null}
          </div>
        ) : null}
        {(fase === 'buscando' || fase === 'reto') && (
          <div className="absolute bottom-0 inset-x-0 bg-black/60 p-3 text-center text-xl">{mensaje}</div>
        )}
      </div>

      {(fase === 'listo' || fase === 'buscando' || fase === 'reto') && (
        <div className="mt-4 w-full max-w-xl space-y-3">
          <div className="grid grid-cols-3 gap-2 text-sm">
            {(['auto', 'entrada', 'salida'] as const).map((t) => (
              <button
                key={t}
                onClick={() => setTipo(t)}
                className={`rounded-lg border px-3 py-2 ${tipo === t ? 'border-emerald-400 bg-emerald-900/40' : 'border-zinc-700'}`}
              >
                {t === 'auto' ? 'Automático' : t === 'entrada' ? 'Entrada' : 'Salida'}
              </button>
            ))}
          </div>
          {fase === 'listo' ? (
            <button onClick={() => void marcarRostro()} className="w-full rounded-xl bg-emerald-600 py-5 text-2xl font-semibold">
              Marcar con el rostro
            </button>
          ) : (
            <button
              onClick={() => {
                cancelar.current = true;
              }}
              className="w-full rounded-xl border border-zinc-600 py-4 text-lg"
            >
              Cancelar
            </button>
          )}
          <button onClick={() => setFase('pin')} className="w-full rounded-xl border border-zinc-700 py-3 text-zinc-300">
            No me reconoce: usar cédula y PIN
          </button>
          <p className="text-center text-xs text-zinc-500">
            {conRostro} trabajador(es) con rostro registrado · {datos?.trabajadores.length ?? 0} en la obra
          </p>
        </div>
      )}

      {fase === 'pin' && (
        <form
          className="mt-4 w-full max-w-xl space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void marcarPin();
          }}
        >
          <p className="text-sm text-amber-300">La marcación con cédula y PIN queda pendiente de revisión por RRHH, con foto.</p>
          <input
            inputMode="numeric"
            placeholder="Cédula"
            value={cedula}
            onChange={(e) => setCedula(e.target.value)}
            className="w-full rounded-lg bg-zinc-900 border border-zinc-700 px-4 py-3 text-xl"
          />
          <input
            inputMode="numeric"
            type="password"
            placeholder="PIN"
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            className="w-full rounded-lg bg-zinc-900 border border-zinc-700 px-4 py-3 text-xl"
          />
          <button type="submit" className="w-full rounded-xl bg-emerald-600 py-4 text-xl font-semibold">
            Marcar
          </button>
          <button type="button" onClick={() => setFase('listo')} className="w-full rounded-xl border border-zinc-700 py-3">
            Volver
          </button>
        </form>
      )}
    </main>
  );
}
