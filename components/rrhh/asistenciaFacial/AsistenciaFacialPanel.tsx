'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { abrirCamara, capturaJpeg, cargarHuman, embeddingDeImagen, leerRostro } from '@/lib/rrhh/asistenciaFacial/clienteRostro';

type Sitio = { proyecto_id: string; nombre: string };
type Tab = 'kioscos' | 'rostros' | 'hikvision' | 'sindicato';

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { credentials: 'include', ...init, headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) } });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((j as { hint?: string; error?: string }).hint || (j as { error?: string }).error || 'Error');
  return j as T;
}

function urlAbsoluta(ruta: string) {
  return typeof window === 'undefined' ? ruta : `${window.location.origin}${ruta}`;
}

async function qrDataUrl(texto: string): Promise<string> {
  const QR = await import('qrcode');
  return QR.toDataURL(texto, { width: 320, margin: 1 });
}

export default function AsistenciaFacialPanel() {
  const [sitios, setSitios] = useState<Sitio[]>([]);
  const [proyectoId, setProyectoId] = useState('');
  const [tab, setTab] = useState<Tab>('kioscos');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<{ sitios: Sitio[] }>('/api/rrhh/asistencia-facial/sitios')
      .then((j) => {
        setSitios(j.sitios);
        const q = new URLSearchParams(window.location.search).get('proyecto_id');
        setProyectoId(q || j.sitios[0]?.proyecto_id || '');
      })
      .catch((e) => setError(e.message));
  }, []);

  const q = `proyecto_id=${encodeURIComponent(proyectoId)}`;

  return (
    <main className="min-h-screen bg-zinc-950 text-zinc-100 p-4 md:p-8">
      <div className="mx-auto max-w-6xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold">Asistencia facial en obra</h1>
            <p className="text-sm text-zinc-400">Kioscos, registro de rostros, terminales Hikvision y enlace del sindicato.</p>
          </div>
          <div className="flex gap-2 text-sm">
            <Link href={`/rrhh/asistencia/planilla?${q}`} className="rounded-lg border border-zinc-700 px-3 py-2">
              Planilla semanal
            </Link>
            <Link href="/rrhh/asistencia" className="rounded-lg border border-zinc-700 px-3 py-2">
              Asistencia diaria
            </Link>
            <Link href="/rrhh/asistencia/feriados" className="rounded-lg border border-zinc-700 px-3 py-2">
              Feriados y horas extra
            </Link>
          </div>
        </div>

        <label className="block text-sm">
          Obra
          <select
            value={proyectoId}
            onChange={(e) => setProyectoId(e.target.value)}
            className="mt-1 w-full max-w-md rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2"
          >
            {sitios.map((s) => (
              <option key={s.proyecto_id} value={s.proyecto_id}>
                {s.nombre}
              </option>
            ))}
          </select>
        </label>

        <div className="flex flex-wrap gap-2">
          {(
            [
              ['kioscos', 'Kioscos'],
              ['rostros', 'Rostros y PIN'],
              ['hikvision', 'Terminales Hikvision'],
              ['sindicato', 'Enlace sindicato'],
            ] as Array<[Tab, string]>
          ).map(([k, label]) => (
            <button
              key={k}
              onClick={() => setTab(k)}
              className={`rounded-lg px-3 py-2 text-sm border ${tab === k ? 'border-emerald-400 bg-emerald-900/30' : 'border-zinc-700'}`}
            >
              {label}
            </button>
          ))}
        </div>

        {error ? <p className="text-rose-400">{error}</p> : null}
        {proyectoId && tab === 'kioscos' ? <Kioscos q={q} /> : null}
        {proyectoId && tab === 'rostros' ? <Rostros q={q} proyectoId={proyectoId} /> : null}
        {proyectoId && tab === 'hikvision' ? <Hikvision q={q} /> : null}
        {proyectoId && tab === 'sindicato' ? <Sindicato q={q} /> : null}
      </div>
    </main>
  );
}

function Kioscos({ q }: { q: string }) {
  type K = { id: string; nombre: string; token_pista: string | null; activo: boolean; ultimo_uso_at: string | null };
  const [lista, setLista] = useState<K[]>([]);
  const [nombre, setNombre] = useState('Kiosco');
  const [nuevo, setNuevo] = useState<{ url: string; qr: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    try {
      const j = await api<{ kioscos: K[] }>(`/api/rrhh/asistencia-facial/kioscos?${q}`);
      setLista(j.kioscos);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error');
    }
  }, [q]);
  useEffect(() => {
    void cargar();
  }, [cargar]);

  const crear = async () => {
    try {
      const j = await api<{ ruta: string }>('/api/rrhh/asistencia-facial/kioscos', { method: 'POST', body: JSON.stringify({ proyecto_id: q.split('=')[1], nombre }) });
      const url = urlAbsoluta(j.ruta);
      setNuevo({ url, qr: await qrDataUrl(url) });
      await cargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error');
    }
  };

  const cambiar = async (id: string, activo: boolean) => {
    await api('/api/rrhh/asistencia-facial/kioscos', { method: 'PATCH', body: JSON.stringify({ id, activo }) });
    await cargar();
  };

  return (
    <section className="space-y-3 rounded-xl border border-zinc-800 p-4">
      <p className="text-sm text-zinc-400">
        Active un kiosco por obra y abra su enlace en la tablet o el teléfono. El enlace se muestra una sola vez: guárdelo o escanee el QR.
      </p>
      <div className="flex flex-wrap gap-2">
        <input value={nombre} onChange={(e) => setNombre(e.target.value)} className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2" />
        <button onClick={() => void crear()} className="rounded-lg bg-emerald-600 px-4 py-2">
          Crear kiosco
        </button>
      </div>
      {error ? <p className="text-rose-400 text-sm">{error}</p> : null}
      {nuevo ? (
        <div className="rounded-lg border border-emerald-700 bg-emerald-950/30 p-3 space-y-2">
          <p className="text-sm">Enlace del kiosco (solo se muestra ahora):</p>
          <p className="break-all font-mono text-sm">{nuevo.url}</p>
          <div className="flex gap-2">
            <button onClick={() => void navigator.clipboard.writeText(nuevo.url)} className="rounded border border-zinc-600 px-3 py-1 text-sm">
              Copiar
            </button>
            <a href={nuevo.qr} download="kiosco-qr.png" className="rounded border border-zinc-600 px-3 py-1 text-sm">
              Descargar QR
            </a>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={nuevo.qr} alt="Código QR del kiosco" className="h-40 w-40 bg-white p-1" />
        </div>
      ) : null}
      <ul className="divide-y divide-zinc-800">
        {lista.map((k) => (
          <li key={k.id} className="flex items-center justify-between py-2 text-sm">
            <span>
              {k.nombre} <span className="text-zinc-500">{k.token_pista}</span>{' '}
              <span className={k.activo ? 'text-emerald-400' : 'text-zinc-500'}>{k.activo ? 'Activo' : 'Desactivado'}</span>
            </span>
            <button onClick={() => void cambiar(k.id, !k.activo)} className="rounded border border-zinc-700 px-3 py-1">
              {k.activo ? 'Desactivar' : 'Activar'}
            </button>
          </li>
        ))}
        {!lista.length ? <li className="py-2 text-sm text-zinc-500">No hay kioscos en esta obra.</li> : null}
      </ul>
    </section>
  );
}

type TrabajadorRostro = {
  id: string;
  nombre: string;
  cedula: string;
  oficio: string;
  rostro: { origen: string; consentimiento: boolean; foto_url: string | null; actualizado_at: string } | null;
  consentimiento_ficha: boolean | null;
  foto_ficha: { origen: string; url: string } | null;
  tiene_pin: boolean;
};

function Rostros({ q, proyectoId }: { q: string; proyectoId: string }) {
  const [lista, setLista] = useState<TrabajadorRostro[]>([]);
  const [sel, setSel] = useState<TrabajadorRostro | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [consent, setConsent] = useState(false);
  const [pin, setPin] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const cargar = useCallback(async () => {
    try {
      const j = await api<{ trabajadores: TrabajadorRostro[] }>(`/api/rrhh/asistencia-facial/rostros?${q}`);
      setLista(j.trabajadores);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error');
    }
  }, [q]);
  useEffect(() => {
    void cargar();
  }, [cargar]);

  useEffect(() => {
    if (!sel) return;
    let cancel = false;
    (async () => {
      try {
        await cargarHuman();
        if (!cancel && videoRef.current) streamRef.current = await abrirCamara(videoRef.current);
      } catch {
        setAviso('No se pudo abrir la cámara o cargar el modelo.');
      }
    })();
    return () => {
      cancel = true;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, [sel]);

  const guardar = async (embedding: number[], foto: string | null, origen: string) => {
    if (!sel) return;
    try {
      await api(`/api/rrhh/asistencia-facial/rostros/${sel.id}`, {
        method: 'POST',
        body: JSON.stringify({ proyecto_id: proyectoId, embedding, foto, consentimiento: consent || Boolean(sel.rostro?.consentimiento), origen }),
      });
      setAviso('Rostro registrado.');
      await cargar();
    } catch (e) {
      setAviso(e instanceof Error ? e.message : 'Error');
    }
  };

  const capturar = async () => {
    const v = videoRef.current;
    if (!v) return;
    setAviso('Analizando…');
    for (let i = 0; i < 20; i += 1) {
      const l = await leerRostro(v);
      if (l.embedding && l.rostros === 1) {
        await guardar(l.embedding, capturaJpeg(v, 400, 0.7), 'rrhh_captura');
        return;
      }
      await new Promise((r) => setTimeout(r, 200));
    }
    setAviso('No se detectó un rostro. Mejore la luz y mire de frente.');
  };

  const desdeFicha = async () => {
    if (!sel?.foto_ficha) return;
    setAviso('Analizando la foto de la ficha…');
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = sel.foto_ficha.url;
    try {
      await img.decode();
      const emb = await embeddingDeImagen(img);
      if (!emb) {
        setAviso('No se detectó un rostro en la foto de la ficha.');
        return;
      }
      await guardar(emb, null, sel.foto_ficha.origen);
    } catch {
      setAviso('No se pudo leer la foto de la ficha (puede estar en un almacenamiento privado). Capture el rostro con la cámara.');
    }
  };

  const asignarPin = async () => {
    if (!sel) return;
    try {
      await api(`/api/rrhh/asistencia-facial/rostros/${sel.id}`, { method: 'PATCH', body: JSON.stringify({ proyecto_id: proyectoId, pin }) });
      setPin('');
      setAviso('PIN guardado.');
      await cargar();
    } catch (e) {
      setAviso(e instanceof Error ? e.message : 'Error');
    }
  };

  const eliminar = async (accion: 'eliminar_rostro' | 'revocar_consentimiento') => {
    if (!sel) return;
    await api(`/api/rrhh/asistencia-facial/rostros/${sel.id}`, { method: 'PATCH', body: JSON.stringify({ proyecto_id: proyectoId, accion }) });
    setAviso(accion === 'revocar_consentimiento' ? 'Consentimiento revocado y rostro eliminado.' : 'Rostro eliminado.');
    await cargar();
  };

  return (
    <section className="grid gap-4 md:grid-cols-2">
      <div className="rounded-xl border border-zinc-800 p-4">
        {error ? <p className="text-rose-400 text-sm">{error}</p> : null}
        <ul className="divide-y divide-zinc-800">
          {lista.map((t) => (
            <li key={t.id}>
              <button
                onClick={() => {
                  setSel(t);
                  setConsent(Boolean(t.rostro?.consentimiento));
                  setAviso(null);
                }}
                className={`w-full py-2 text-left text-sm ${sel?.id === t.id ? 'text-emerald-300' : ''}`}
              >
                <span className="font-medium">{t.nombre}</span> <span className="text-zinc-500">{t.cedula}</span>
                <span className="block text-xs text-zinc-400">
                  {t.rostro ? (t.rostro.consentimiento ? 'Rostro registrado' : 'Rostro sin consentimiento') : 'Sin rostro'}
                  {t.tiene_pin ? ' · PIN asignado' : ''}
                  {t.foto_ficha ? ` · foto en ficha (${t.foto_ficha.origen === 'selfie_hoja_vida' ? 'selfie' : 'perfil'})` : ''}
                </span>
              </button>
            </li>
          ))}
          {!lista.length ? <li className="py-2 text-sm text-zinc-500">No hay trabajadores activos en esta obra.</li> : null}
        </ul>
      </div>
      <div className="rounded-xl border border-zinc-800 p-4 space-y-3">
        {!sel ? <p className="text-sm text-zinc-500">Seleccione un trabajador.</p> : null}
        {sel ? (
          <>
            <h2 className="font-semibold">{sel.nombre}</h2>
            <div className="aspect-[4/3] overflow-hidden rounded-lg bg-black">
              <video ref={videoRef} className="h-full w-full object-cover -scale-x-100" playsInline muted />
            </div>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-1" />
              <span>El trabajador autorizó el uso de su rostro para marcar asistencia (consentimiento biométrico).</span>
            </label>
            {sel.consentimiento_ficha === false ? (
              <p className="text-sm text-amber-300">En su ficha figura que no autorizó el uso biométrico.</p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <button onClick={() => void capturar()} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm">
                {sel.rostro ? 'Volver a capturar rostro' : 'Capturar rostro'}
              </button>
              {sel.foto_ficha ? (
                <button onClick={() => void desdeFicha()} className="rounded-lg border border-zinc-600 px-4 py-2 text-sm">
                  Usar foto de la ficha
                </button>
              ) : null}
              {sel.rostro ? (
                <>
                  <button onClick={() => void eliminar('eliminar_rostro')} className="rounded-lg border border-zinc-600 px-4 py-2 text-sm">
                    Eliminar rostro
                  </button>
                  <button onClick={() => void eliminar('revocar_consentimiento')} className="rounded-lg border border-rose-700 px-4 py-2 text-sm text-rose-300">
                    Revocar consentimiento
                  </button>
                </>
              ) : null}
            </div>
            <div className="flex gap-2">
              <input
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                inputMode="numeric"
                placeholder="PIN de respaldo (4 a 6 dígitos)"
                className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm"
              />
              <button onClick={() => void asignarPin()} className="rounded-lg border border-zinc-600 px-3 py-2 text-sm">
                Guardar PIN
              </button>
            </div>
            {sel.rostro?.foto_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={sel.rostro.foto_url} alt="Referencia" className="h-24 rounded" />
            ) : null}
            {aviso ? <p className="text-sm text-zinc-300">{aviso}</p> : null}
          </>
        ) : null}
      </div>
    </section>
  );
}

function Hikvision({ q }: { q: string }) {
  type D = { id: string; nombre: string; modelo: string | null; activo: boolean; modo_tipo: string; ultimo_evento_at: string | null; ultimo_evento_resumen: string | null };
  const [lista, setLista] = useState<D[]>([]);
  const [nombre, setNombre] = useState('Terminal entrada');
  const [modelo, setModelo] = useState('');
  const [nuevo, setNuevo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [importar, setImportar] = useState<{ id: string; texto: string } | null>(null);
  const [resImport, setResImport] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    try {
      const j = await api<{ dispositivos: D[] }>(`/api/rrhh/asistencia-facial/dispositivos?${q}`);
      setLista(j.dispositivos);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error');
    }
  }, [q]);
  useEffect(() => {
    void cargar();
  }, [cargar]);

  const crear = async () => {
    try {
      const j = await api<{ ruta_push: string }>('/api/rrhh/asistencia-facial/dispositivos', {
        method: 'POST',
        body: JSON.stringify({ proyecto_id: decodeURIComponent(q.split('=')[1]), nombre, modelo }),
      });
      setNuevo(urlAbsoluta(j.ruta_push));
      await cargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error');
    }
  };

  const enviarImport = async () => {
    if (!importar) return;
    try {
      const respuesta = JSON.parse(importar.texto);
      const j = await api<Record<string, unknown>>('/api/rrhh/asistencia-facial/hikvision/importar', {
        method: 'POST',
        body: JSON.stringify({ dispositivo_id: importar.id, respuesta }),
      });
      setResImport(`Guardados: ${j.guardados}. Duplicados: ${j.duplicados}. Ignorados: ${j.ignorados}.`);
    } catch (e) {
      setResImport(e instanceof Error ? e.message : 'Error');
    }
  };

  return (
    <section className="space-y-3 rounded-xl border border-zinc-800 p-4">
      <p className="text-sm text-zinc-400">
        Registre cada terminal y configure en el equipo el envío de eventos (HTTP Listening) a la URL generada. La URL incluye el secreto y se muestra una sola vez.
        Pasos detallados en docs/asistencia-facial-hikvision.md.
      </p>
      <div className="flex flex-wrap gap-2">
        <input value={nombre} onChange={(e) => setNombre(e.target.value)} className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2" />
        <input value={modelo} onChange={(e) => setModelo(e.target.value)} placeholder="Modelo (ej. DS-K1T341)" className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2" />
        <button onClick={() => void crear()} className="rounded-lg bg-emerald-600 px-4 py-2">
          Registrar terminal
        </button>
      </div>
      {error ? <p className="text-sm text-rose-400">{error}</p> : null}
      {nuevo ? (
        <div className="rounded-lg border border-emerald-700 bg-emerald-950/30 p-3">
          <p className="text-sm">URL de envío para la terminal (solo se muestra ahora):</p>
          <p className="break-all font-mono text-sm">{nuevo}</p>
          <button onClick={() => void navigator.clipboard.writeText(nuevo)} className="mt-2 rounded border border-zinc-600 px-3 py-1 text-sm">
            Copiar
          </button>
        </div>
      ) : null}
      <ul className="divide-y divide-zinc-800">
        {lista.map((d) => (
          <li key={d.id} className="py-2 text-sm">
            <div className="flex items-center justify-between">
              <span>
                {d.nombre} {d.modelo ? <span className="text-zinc-500">({d.modelo})</span> : null}{' '}
                <span className={d.activo ? 'text-emerald-400' : 'text-zinc-500'}>{d.activo ? 'Activa' : 'Desactivada'}</span>
              </span>
              <span className="flex gap-2">
                <button onClick={() => setImportar({ id: d.id, texto: '' })} className="rounded border border-zinc-700 px-3 py-1">
                  Importar eventos
                </button>
                <button
                  onClick={() =>
                    void api('/api/rrhh/asistencia-facial/dispositivos', { method: 'PATCH', body: JSON.stringify({ id: d.id, activo: !d.activo }) }).then(cargar)
                  }
                  className="rounded border border-zinc-700 px-3 py-1"
                >
                  {d.activo ? 'Desactivar' : 'Activar'}
                </button>
              </span>
            </div>
            <p className="text-xs text-zinc-500">
              Último evento: {d.ultimo_evento_at ? new Date(d.ultimo_evento_at).toLocaleString('es-VE') : 'ninguno'}
              {d.ultimo_evento_resumen ? ` · ${d.ultimo_evento_resumen}` : ''}
            </p>
          </li>
        ))}
      </ul>
      {importar ? (
        <div className="space-y-2">
          <p className="text-sm">Pegue la respuesta JSON de /ISAPI/AccessControl/AcsEvent?format=json</p>
          <textarea
            value={importar.texto}
            onChange={(e) => setImportar({ ...importar, texto: e.target.value })}
            rows={8}
            className="w-full rounded-lg border border-zinc-700 bg-zinc-900 p-2 font-mono text-xs"
          />
          <button onClick={() => void enviarImport()} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm">
            Importar
          </button>
          {resImport ? <p className="text-sm">{resImport}</p> : null}
        </div>
      ) : null}
    </section>
  );
}

function Sindicato({ q }: { q: string }) {
  type E = { id: string; etiqueta: string | null; token_pista: string | null; activo: boolean; expira_at: string | null; accesos: number; ultimo_acceso_at: string | null };
  type A = { id: string; enlace_id: string; accedido_at: string; ip: string | null; semana: string | null };
  const [lista, setLista] = useState<E[]>([]);
  const [accesos, setAccesos] = useState<A[]>([]);
  const [etiqueta, setEtiqueta] = useState('Sindicato');
  const [expira, setExpira] = useState('');
  const [nuevo, setNuevo] = useState<{ url: string; qr: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    try {
      const j = await api<{ enlaces: E[]; accesos: A[] }>(`/api/rrhh/asistencia-facial/sindicato?${q}`);
      setLista(j.enlaces);
      setAccesos(j.accesos);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error');
    }
  }, [q]);
  useEffect(() => {
    void cargar();
  }, [cargar]);

  const crear = async () => {
    try {
      const j = await api<{ ruta: string }>('/api/rrhh/asistencia-facial/sindicato', {
        method: 'POST',
        body: JSON.stringify({
          proyecto_id: decodeURIComponent(q.split('=')[1]),
          etiqueta,
          expira_at: expira ? new Date(`${expira}T23:59:59-04:00`).toISOString() : null,
        }),
      });
      const url = urlAbsoluta(j.ruta);
      setNuevo({ url, qr: await qrDataUrl(url) });
      await cargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error');
    }
  };

  return (
    <section className="space-y-3 rounded-xl border border-zinc-800 p-4">
      <p className="text-sm text-zinc-400">
        Enlace de solo lectura: trabajadores de la obra (nombre, cédula, cargo, fecha de ingreso, categoría), asistencia semanal y resumen de horas extra,
        sábados y domingos. No muestra salarios, teléfonos, datos personales ni fotos. Cada acceso queda registrado. No se envía a nadie desde aquí.
      </p>
      <div className="flex flex-wrap gap-2">
        <input value={etiqueta} onChange={(e) => setEtiqueta(e.target.value)} className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2" />
        <label className="text-sm flex items-center gap-2">
          Vence
          <input type="date" value={expira} onChange={(e) => setExpira(e.target.value)} className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2" />
        </label>
        <button onClick={() => void crear()} className="rounded-lg bg-emerald-600 px-4 py-2">
          Crear enlace
        </button>
      </div>
      {error ? <p className="text-sm text-rose-400">{error}</p> : null}
      {nuevo ? (
        <div className="rounded-lg border border-emerald-700 bg-emerald-950/30 p-3 space-y-2">
          <p className="text-sm">Enlace (solo se muestra ahora):</p>
          <p className="break-all font-mono text-sm">{nuevo.url}</p>
          <button onClick={() => void navigator.clipboard.writeText(nuevo.url)} className="rounded border border-zinc-600 px-3 py-1 text-sm">
            Copiar
          </button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={nuevo.qr} alt="Código QR del enlace" className="h-40 w-40 bg-white p-1" />
        </div>
      ) : null}
      <ul className="divide-y divide-zinc-800">
        {lista.map((e) => (
          <li key={e.id} className="flex items-center justify-between py-2 text-sm">
            <span>
              {e.etiqueta ?? 'Sindicato'} <span className="text-zinc-500">{e.token_pista}</span>{' '}
              <span className={e.activo ? 'text-emerald-400' : 'text-zinc-500'}>{e.activo ? 'Activo' : 'Revocado'}</span>
              {e.expira_at ? <span className="text-zinc-500"> · vence {new Date(e.expira_at).toLocaleDateString('es-VE')}</span> : null}
              <span className="text-zinc-500"> · {e.accesos} acceso(s)</span>
            </span>
            {e.activo ? (
              <button
                onClick={() => void api('/api/rrhh/asistencia-facial/sindicato', { method: 'PATCH', body: JSON.stringify({ id: e.id }) }).then(cargar)}
                className="rounded border border-rose-700 px-3 py-1 text-rose-300"
              >
                Revocar
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      <div>
        <h3 className="text-sm font-semibold">Últimos accesos</h3>
        <ul className="text-xs text-zinc-400">
          {accesos.map((a) => (
            <li key={a.id}>
              {new Date(a.accedido_at).toLocaleString('es-VE')} · IP {a.ip ?? '—'} · semana {a.semana ?? '—'}
            </li>
          ))}
          {!accesos.length ? <li>Sin accesos.</li> : null}
        </ul>
      </div>
    </section>
  );
}
