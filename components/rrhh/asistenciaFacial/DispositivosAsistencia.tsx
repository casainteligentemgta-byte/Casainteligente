'use client';

import { useCallback, useEffect, useState } from 'react';

type Kiosco = {
  id: string;
  nombre: string;
  token_pista: string | null;
  activo: boolean;
  ultimo_uso_at: string | null;
  revocado_at: string | null;
};

type Equipo = {
  id: string;
  nombre: string;
  modelo: string | null;
  activo: boolean;
  host?: string | null;
  puerto?: number | null;
  usar_https?: boolean | null;
  usuario?: string | null;
  tiene_clave?: boolean;
  ultimo_evento_at: string | null;
  ultimo_evento_resumen: string | null;
  ultima_prueba_at?: string | null;
  ultima_prueba_ok?: boolean | null;
  ultima_prueba_mensaje?: string | null;
};

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((j as { hint?: string; error?: string }).hint || (j as { error?: string }).error || 'Error');
  return j as T;
}

function urlAbsoluta(ruta: string) {
  return typeof window === 'undefined' ? ruta : window.location.origin + ruta;
}

async function qrDataUrl(texto: string): Promise<string> {
  const QR = await import('qrcode');
  return QR.toDataURL(texto, { width: 280, margin: 1 });
}

function cuando(iso: string | null | undefined): string {
  if (!iso) return 'Nunca';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Nunca';
  return d.toLocaleString('es-VE', { timeZone: 'America/Caracas', dateStyle: 'short', timeStyle: 'short' });
}

const PASOS_ROSTRO = [
  'Abra Asistencia facial y elija la obra.',
  'Entre en la pestaña «Rostros y PIN».',
  'Seleccione al trabajador de la lista.',
  'Marque que el trabajador autorizó el uso de su rostro (consentimiento biométrico). Sin ese consentimiento no se guarda el rostro.',
  'Capture el rostro con la cámara, de frente y con buena luz, o use la foto de la ficha si está disponible.',
  'Si hace falta un respaldo, asigne un PIN de 4 a 6 dígitos y guárdelo.',
  'En la tableta, abra el enlace o el QR del kiosco. El trabajador se acerca a la cámara para marcar entrada o salida.',
];

export default function DispositivosAsistencia({ proyectoId, obraNombre }: { proyectoId: string; obraNombre: string }) {
  const q = 'proyecto_id=' + encodeURIComponent(proyectoId);
  const [kioscos, setKioscos] = useState<Kiosco[]>([]);
  const [equipos, setEquipos] = useState<Equipo[]>([]);
  const [migracion, setMigracion] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const [nombreTablet, setNombreTablet] = useState('Tableta de asistencia');
  const [enlace, setEnlace] = useState<{ nombre: string; url: string; qr: string } | null>(null);

  const [nombreEq, setNombreEq] = useState('Terminal Hikvision');
  const [modelo, setModelo] = useState('');
  const [host, setHost] = useState('');
  const [puerto, setPuerto] = useState('80');
  const [https, setHttps] = useState(false);
  const [usuario, setUsuario] = useState('admin');
  const [contrasena, setContrasena] = useState('');
  const [editando, setEditando] = useState<string | null>(null);
  const [claveEdit, setClaveEdit] = useState('');
  const [probando, setProbando] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    if (!proyectoId) return;
    setError(null);
    try {
      const [k, d] = await Promise.all([
        api<{ kioscos: Kiosco[] }>('/api/rrhh/asistencia-facial/kioscos?' + q),
        api<{ dispositivos: Equipo[]; migracion_pendiente?: boolean }>('/api/rrhh/asistencia-facial/dispositivos?' + q),
      ]);
      setKioscos(k.kioscos ?? []);
      setEquipos(d.dispositivos ?? []);
      setMigracion(Boolean(d.migracion_pendiente));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error');
    }
  }, [proyectoId, q]);

  useEffect(() => {
    setEnlace(null);
    setAviso(null);
    setEditando(null);
    void cargar();
  }, [cargar]);

  const mostrarEnlace = async (nombre: string, ruta: string) => {
    const url = urlAbsoluta(ruta);
    setEnlace({ nombre, url, qr: await qrDataUrl(url) });
  };

  const registrarTablet = async () => {
    setError(null);
    try {
      const j = await api<{ ruta: string; kiosco: { nombre: string } }>('/api/rrhh/asistencia-facial/kioscos', {
        method: 'POST',
        body: JSON.stringify({ proyecto_id: proyectoId, nombre: nombreTablet }),
      });
      await mostrarEnlace(j.kiosco?.nombre || nombreTablet, j.ruta);
      setAviso('Tableta registrada. El enlace y el QR se muestran una sola vez: guárdelos en la tableta.');
      await cargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error');
    }
  };

  const cambiarTablet = async (id: string, body: Record<string, unknown>, nombre: string) => {
    setError(null);
    try {
      const j = await api<{ ruta?: string }>('/api/rrhh/asistencia-facial/kioscos', {
        method: 'PATCH',
        body: JSON.stringify({ id, ...body }),
      });
      if (j.ruta) {
        await mostrarEnlace(nombre, j.ruta);
        setAviso('Enlace regenerado. El enlace anterior dejó de funcionar.');
      }
      await cargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error');
    }
  };

  const registrarEquipo = async () => {
    setError(null);
    try {
      await api('/api/rrhh/asistencia-facial/dispositivos', {
        method: 'POST',
        body: JSON.stringify({
          proyecto_id: proyectoId,
          nombre: nombreEq,
          modelo,
          host,
          puerto: Number(puerto) || 80,
          usar_https: https,
          usuario,
          contrasena,
        }),
      });
      setContrasena('');
      setAviso('Equipo registrado en ' + obraNombre + '. La contraseña quedó guardada y no se vuelve a mostrar.');
      await cargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error');
    }
  };

  const guardarEquipo = async (eq: Equipo, cambios: Record<string, unknown>) => {
    setError(null);
    try {
      await api('/api/rrhh/asistencia-facial/dispositivos', {
        method: 'PATCH',
        body: JSON.stringify({ id: eq.id, ...cambios }),
      });
      setClaveEdit('');
      setEditando(null);
      setAviso('Equipo actualizado.');
      await cargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error');
    }
  };

  const probar = async (id: string) => {
    setProbando(id);
    setError(null);
    try {
      const j = await api<{ ok: boolean; mensaje: string }>('/api/rrhh/asistencia-facial/dispositivos/probar', {
        method: 'POST',
        body: JSON.stringify({ id }),
      });
      setAviso(j.mensaje);
      await cargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error');
    } finally {
      setProbando(null);
    }
  };

  return (
    <section id="dispositivos-asistencia" className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
      <div>
        <h2 className="text-base font-semibold">Dispositivos de asistencia</h2>
        <p className="text-sm text-zinc-400">Tabletas y equipos Hikvision de la obra {obraNombre || 'seleccionada'}.</p>
      </div>
      {error ? <p className="text-sm text-rose-400">{error}</p> : null}
      {aviso ? <p className="text-sm text-emerald-300">{aviso}</p> : null}

      <div className="space-y-3 rounded-xl border border-zinc-800 p-3">
        <h3 className="text-sm font-semibold">Tableta (kiosco)</h3>
        <div className="flex flex-wrap gap-2">
          <input
            value={nombreTablet}
            onChange={(e) => setNombreTablet(e.target.value)}
            placeholder="Nombre de la tableta"
            className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm"
          />
          <button onClick={() => void registrarTablet()} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm">
            Registrar o activar tableta
          </button>
        </div>
        {enlace ? (
          <div className="rounded-lg border border-emerald-700 bg-emerald-950/30 p-3">
            <p className="text-sm">Enlace del kiosco de {enlace.nombre} (solo se muestra ahora):</p>
            <p className="break-all font-mono text-sm">{enlace.url}</p>
            <img src={enlace.qr} alt={'Código QR de ' + enlace.nombre} className="mt-2 h-40 w-40 rounded bg-white p-1" />
            <button onClick={() => void navigator.clipboard.writeText(enlace.url)} className="mt-2 rounded border border-zinc-600 px-3 py-1 text-sm">
              Copiar enlace
            </button>
          </div>
        ) : null}
        {kioscos.length === 0 ? <p className="text-sm text-zinc-400">No hay tabletas registradas en esta obra.</p> : null}
        <ul className="divide-y divide-zinc-800">
          {kioscos.map((k) => (
            <li key={k.id} className="space-y-2 py-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-medium">
                    {k.nombre}{' '}
                    <span className={k.activo ? 'text-emerald-300' : 'text-rose-300'}>{k.activo ? 'Activa' : 'Revocada'}</span>
                  </p>
                  <p className="text-xs text-zinc-400">
                    Última vez vista: {cuando(k.ultimo_uso_at)}
                    {k.token_pista ? ' · enlace …' + k.token_pista : ''}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {!k.activo ? (
                    <button onClick={() => void cambiarTablet(k.id, { activo: true }, k.nombre)} className="rounded border border-zinc-600 px-3 py-1">
                      Activar
                    </button>
                  ) : (
                    <button onClick={() => void cambiarTablet(k.id, { activo: false }, k.nombre)} className="rounded border border-rose-700 px-3 py-1 text-rose-300">
                      Revocar
                    </button>
                  )}
                  <button onClick={() => void cambiarTablet(k.id, { regenerar: true }, k.nombre)} className="rounded border border-zinc-600 px-3 py-1">
                    Regenerar enlace y QR
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>

        <details className="rounded-lg border border-zinc-800 p-3">
          <summary className="cursor-pointer text-sm font-medium">Guía para registrar rostros, paso a paso</summary>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-zinc-300">
            {PASOS_ROSTRO.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ol>
          <a href="/rrhh/asistencia/facial" className="mt-2 inline-block text-sm text-emerald-300 underline">
            Ir a Asistencia facial
          </a>
        </details>
      </div>

      <div className="space-y-3 rounded-xl border border-zinc-800 p-3">
        <h3 className="text-sm font-semibold">Equipo Hikvision</h3>
        <p className="text-xs text-zinc-400">
          La contraseña se guarda cifrada y no se vuelve a mostrar. La prueba de conexión sale desde el servidor: si la terminal solo está en la red local de la obra, puede no alcanzarla.
        </p>
        {migracion ? (
          <p className="text-sm text-amber-300">Falta aplicar la migración de conexión de equipos. Mientras tanto se listan los equipos, pero no se pueden guardar IP, puerto ni contraseña.</p>
        ) : null}
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-sm">
            Nombre
            <input value={nombreEq} onChange={(e) => setNombreEq(e.target.value)} className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2" />
          </label>
          <label className="text-sm">
            Modelo
            <input value={modelo} onChange={(e) => setModelo(e.target.value)} placeholder="Ej. DS-K1T341" className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2" />
          </label>
          <label className="text-sm">
            IP o host
            <input value={host} onChange={(e) => setHost(e.target.value)} placeholder="192.168.1.64" className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2" />
          </label>
          <label className="text-sm">
            Puerto
            <input value={puerto} onChange={(e) => setPuerto(e.target.value)} inputMode="numeric" className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2" />
          </label>
          <label className="text-sm">
            Usuario
            <input value={usuario} onChange={(e) => setUsuario(e.target.value)} className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2" />
          </label>
          <label className="text-sm">
            Contraseña
            <input type="password" value={contrasena} onChange={(e) => setContrasena(e.target.value)} autoComplete="new-password" className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2" />
          </label>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={https} onChange={(e) => setHttps(e.target.checked)} />
          Usar HTTPS
        </label>
        <p className="text-xs text-zinc-400">Obra: {obraNombre}</p>
        <button onClick={() => void registrarEquipo()} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm">
          Registrar equipo
        </button>

        {equipos.length === 0 ? <p className="text-sm text-zinc-400">No hay equipos Hikvision en esta obra.</p> : null}
        <ul className="divide-y divide-zinc-800">
          {equipos.map((eq) => (
            <li key={eq.id} className="space-y-2 py-3 text-sm">
              <p className="font-medium">
                {eq.nombre}
                {eq.modelo ? ' · ' + eq.modelo : ''}{' '}
                <span className={eq.activo ? 'text-emerald-300' : 'text-zinc-500'}>{eq.activo ? 'Activo' : 'Inactivo'}</span>
              </p>
              <p className="text-xs text-zinc-400">
                {eq.host ? eq.host + ':' + (eq.puerto || 80) : 'Sin IP o host'}
                {eq.usuario ? ' · usuario ' + eq.usuario : ''}
                {eq.tiene_clave ? ' · contraseña guardada' : ' · sin contraseña'}
              </p>
              <p className="text-xs text-zinc-400">Última sincronización: {cuando(eq.ultimo_evento_at)}</p>
              <p className="text-xs text-zinc-400">
                Última prueba: {cuando(eq.ultima_prueba_at)}
                {eq.ultima_prueba_mensaje ? ' · ' + eq.ultima_prueba_mensaje : ''}
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => void probar(eq.id)}
                  disabled={probando === eq.id}
                  className="rounded border border-zinc-600 px-3 py-1 disabled:opacity-50"
                >
                  {probando === eq.id ? 'Probando…' : 'Probar conexión'}
                </button>
                <button onClick={() => setEditando(editando === eq.id ? null : eq.id)} className="rounded border border-zinc-600 px-3 py-1">
                  {editando === eq.id ? 'Cerrar' : 'Editar conexión'}
                </button>
                <button
                  onClick={() => void guardarEquipo(eq, { activo: !eq.activo })}
                  className="rounded border border-zinc-600 px-3 py-1"
                >
                  {eq.activo ? 'Desactivar' : 'Activar'}
                </button>
              </div>
              {editando === eq.id ? (
                <EditorEquipo
                  equipo={eq}
                  clave={claveEdit}
                  setClave={setClaveEdit}
                  onGuardar={(cambios) => void guardarEquipo(eq, cambios)}
                />
              ) : null}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function EditorEquipo({
  equipo,
  clave,
  setClave,
  onGuardar,
}: {
  equipo: Equipo;
  clave: string;
  setClave: (v: string) => void;
  onGuardar: (cambios: Record<string, unknown>) => void;
}) {
  const [nombre, setNombre] = useState(equipo.nombre);
  const [modelo, setModelo] = useState(equipo.modelo ?? '');
  const [host, setHost] = useState(equipo.host ?? '');
  const [puerto, setPuerto] = useState(String(equipo.puerto || 80));
  const [usuario, setUsuario] = useState(equipo.usuario ?? '');
  const [https, setHttps] = useState(Boolean(equipo.usar_https));
  return (
    <div className="grid gap-2 rounded-lg border border-zinc-800 p-3 sm:grid-cols-2">
      <label className="text-sm">
        Nombre
        <input value={nombre} onChange={(e) => setNombre(e.target.value)} className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2" />
      </label>
      <label className="text-sm">
        Modelo
        <input value={modelo} onChange={(e) => setModelo(e.target.value)} className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2" />
      </label>
      <label className="text-sm">
        IP o host
        <input value={host} onChange={(e) => setHost(e.target.value)} className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2" />
      </label>
      <label className="text-sm">
        Puerto
        <input value={puerto} onChange={(e) => setPuerto(e.target.value)} className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2" />
      </label>
      <label className="text-sm">
        Usuario
        <input value={usuario} onChange={(e) => setUsuario(e.target.value)} className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2" />
      </label>
      <label className="text-sm">
        Contraseña nueva
        <input
          type="password"
          value={clave}
          onChange={(e) => setClave(e.target.value)}
          placeholder={equipo.tiene_clave ? 'Dejar en blanco para conservarla' : 'Contraseña'}
          autoComplete="new-password"
          className="mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2"
        />
      </label>
      <label className="flex items-center gap-2 text-sm sm:col-span-2">
        <input type="checkbox" checked={https} onChange={(e) => setHttps(e.target.checked)} />
        Usar HTTPS
      </label>
      <button
        onClick={() =>
          onGuardar({
            nombre,
            modelo,
            host,
            puerto: Number(puerto) || 80,
            usuario,
            usar_https: https,
            ...(clave ? { contrasena: clave } : {}),
          })
        }
        className="rounded-lg bg-emerald-600 px-4 py-2 text-sm sm:col-span-2"
      >
        Guardar conexión
      </button>
    </div>
  );
}
