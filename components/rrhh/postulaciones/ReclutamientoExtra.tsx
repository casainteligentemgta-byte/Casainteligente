'use client';

/** Piezas del panel de postulaciones: compartir enlaces con QR, borradores de test con IA y edición auditada. */

import { useCallback, useEffect, useState } from 'react';

type Entidad = { id: string; nombre: string };
type Familia = { familia: string; nombre: string; grupo: string };

export const card = 'rounded-2xl border border-white/10 bg-zinc-900/60 p-4';
export const inp = 'mt-1 block w-full min-h-[2.5rem] rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-zinc-100';
export const btn = 'inline-flex min-h-[2.5rem] items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold';

export type EnlaceCompartir = { id: string; url: string; etiqueta: string | null; entidad_nombre?: string | null; obra_nombre?: string | null; tipo_personal_nombre?: string | null; tipo: string; cargo_codigo: string | null; cargo_nombre: string | null };

export function tituloEnlace(e: EnlaceCompartir): string {
  if (e.etiqueta) return e.etiqueta;
  if (e.tipo === 'general') return 'Enlace general';
  return (e.cargo_codigo ?? '') + ' · ' + (e.cargo_nombre ?? '');
}

export function textoCompartir(e: EnlaceCompartir): string {
  return 'Hola, completa tu hoja de vida y los tests aquí: ' + e.url;
}

async function qrDataUrl(url: string, ancho = 600): Promise<string> {
  const QR = await import('qrcode');
  return QR.toDataURL(url, { width: ancho, margin: 2, errorCorrectionLevel: 'M' });
}

function descargar(dataUrl: string, nombre: string) {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function escapar(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Abre una ventana imprimible (se puede guardar como PDF) con un cartel por enlace. */
async function imprimirCarteles(enlaces: EnlaceCompartir[]) {
  const w = window.open('', '_blank');
  if (!w) {
    window.alert('El navegador bloqueó la ventana de impresión. Permite ventanas emergentes para este sitio.');
    return;
  }
  const partes: string[] = [];
  for (const e of enlaces) {
    const qr = await qrDataUrl(e.url, 800);
    partes.push(
      '<section class="cartel"><h1>' + escapar(tituloEnlace(e)) + '</h1>' +
      '<h2>¿Buscas trabajo? Postúlate aquí</h2>' +
      '<img src="' + qr + '" alt="Código QR" />' +
      '<p class="txt">Escanea el código QR con la cámara del teléfono y llena tu hoja de vida y los tests.</p>' +
      '<p class="url">' + escapar(e.url) + '</p></section>',
    );
  }
  w.document.write(
    '<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Carteles de postulación</title><style>' +
    'body{font-family:Arial,sans-serif;margin:0;color:#111}.cartel{page-break-after:always;text-align:center;padding:32px 24px}' +
    'h1{font-size:34px;margin:0 0 8px}h2{font-size:26px;margin:0 0 20px;color:#0369a1}img{width:420px;max-width:90vw}' +
    '.txt{font-size:20px;margin-top:18px}.url{font-size:14px;word-break:break-all;color:#444}' +
    '</style></head><body>' + partes.join('') + '<script>window.onload=function(){setTimeout(function(){window.print()},300)}<\/script></body></html>',
  );
  w.document.close();
}

/** Botones para compartir un enlace: QR, descargar PNG, imprimir cartel, compartir nativo. */
export function AccionesCompartir({ e }: { e: EnlaceCompartir }) {
  const [qr, setQr] = useState<string | null>(null);
  const verQr = async () => setQr(qr ? null : await qrDataUrl(e.url, 480));
  const bajar = async () => descargar(await qrDataUrl(e.url, 1000), 'qr-' + tituloEnlace(e).replace(/[^a-z0-9]+/gi, '-').toLowerCase() + '.png');
  const compartir = async () => {
    const nav = navigator as Navigator & { share?: (d: { title?: string; text?: string; url?: string }) => Promise<void> };
    if (nav.share) {
      try { await nav.share({ title: tituloEnlace(e), text: textoCompartir(e), url: e.url }); } catch { /* cancelado */ }
    } else {
      try { await navigator.clipboard.writeText(e.url); window.alert('Enlace copiado.'); } catch { window.prompt('Copia el enlace:', e.url); }
    }
  };
  return (
    <>
      <button type="button" className={btn + ' border border-white/10 text-zinc-200'} onClick={() => void verQr()}>{qr ? 'Ocultar QR' : 'Ver QR'}</button>
      <button type="button" className={btn + ' border border-white/10 text-zinc-200'} onClick={() => void bajar()}>Descargar QR (PNG)</button>
      <button type="button" className={btn + ' border border-white/10 text-zinc-200'} onClick={() => void imprimirCarteles([e])}>Imprimir cartel</button>
      <button type="button" className={btn + ' border border-white/10 text-zinc-200'} onClick={() => void compartir()}>Compartir…</button>
      {qr ? (
        <div className="mt-2 w-full">
          <img src={qr} alt={'QR de ' + tituloEnlace(e)} className="h-48 w-48 rounded-lg bg-white p-1" />
        </div>
      ) : null}
    </>
  );
}

/** Selección de varios enlaces para compartirlos o imprimirlos juntos. */
export function CompartirMasivo({ enlaces, seleccion, setSeleccion }: { enlaces: EnlaceCompartir[]; seleccion: string[]; setSeleccion: (s: string[]) => void }) {
  const elegidos = enlaces.filter((e) => seleccion.includes(e.id));
  const texto = elegidos.map((e) => tituloEnlace(e) + ': ' + e.url).join('\n');
  const wa = 'https://wa.me/?text=' + encodeURIComponent('Postulaciones:\n' + texto);
  const copiar = async () => {
    try { await navigator.clipboard.writeText(texto); window.alert('Enlaces copiados.'); } catch { window.prompt('Copia los enlaces:', texto); }
  };
  const compartir = async () => {
    const nav = navigator as Navigator & { share?: (d: { title?: string; text?: string }) => Promise<void> };
    if (nav.share) { try { await nav.share({ title: 'Enlaces de postulación', text: texto }); } catch { /* cancelado */ } }
    else await copiar();
  };
  return (
    <div className={card}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold">Compartir varios enlaces</p>
        <button type="button" className={btn + ' border border-white/10 text-zinc-300'} onClick={() => setSeleccion(seleccion.length === enlaces.length ? [] : enlaces.map((e) => e.id))}>
          {seleccion.length === enlaces.length && enlaces.length ? 'Quitar selección' : 'Seleccionar todos'}
        </button>
      </div>
      <p className="mt-1 text-xs text-zinc-400">Marca los enlaces en la lista de abajo. Seleccionados: {elegidos.length}.</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <a aria-disabled={!elegidos.length} className={btn + ' border border-emerald-400/30 text-emerald-200 ' + (!elegidos.length ? 'pointer-events-none opacity-40' : '')} href={wa} target="_blank" rel="noreferrer">WhatsApp con los seleccionados</a>
        <button type="button" disabled={!elegidos.length} className={btn + ' bg-sky-600 text-white disabled:opacity-40'} onClick={() => void copiar()}>Copiar seleccionados</button>
        <button type="button" disabled={!elegidos.length} className={btn + ' border border-white/10 text-zinc-200 disabled:opacity-40'} onClick={() => void compartir()}>Compartir…</button>
        <button type="button" disabled={!elegidos.length} className={btn + ' border border-white/10 text-zinc-200 disabled:opacity-40'} onClick={() => void imprimirCarteles(elegidos)}>Imprimir carteles / PDF</button>
      </div>
    </div>
  );
}

type PreguntaB = { categoria: 'tecnica' | 'seguridad' | 'actitud'; enunciado: string; opciones: string[]; correcta: number };
type Borrador = { id: string; familia: string; oficio: string | null; entidad_id: string | null; preguntas: PreguntaB[]; estado: string; modelo: string | null; created_at: string };

/** Borradores de test generados con IA: generar, revisar, editar, aprobar o descartar. */
export function BorradoresIA({ entidades, familias }: { entidades: Entidad[]; familias: Familia[] }) {
  const [lista, setLista] = useState<Borrador[]>([]);
  const [ia, setIa] = useState<boolean | null>(null);
  const [familia, setFamilia] = useState('');
  const [entidad, setEntidad] = useState('');
  const [cantidad, setCantidad] = useState(10);
  const [msg, setMsg] = useState<string | null>(null);
  const [generando, setGenerando] = useState(false);
  const [abierto, setAbierto] = useState<string | null>(null);
  const [edit, setEdit] = useState<PreguntaB[]>([]);
  const [reemplazar, setReemplazar] = useState(true);

  const cargar = useCallback(async () => {
    const r = await fetch('/api/rrhh/postulaciones/borradores-ia', { cache: 'no-store' });
    const j = await r.json();
    setLista(j.borradores ?? []);
    setIa(!!j.ia_disponible);
    if (!r.ok || j.error) setMsg([j.error, j.hint].filter(Boolean).join(' — '));
  }, []);
  useEffect(() => { void cargar(); }, [cargar]);

  const generar = async () => {
    if (!familia) { setMsg('Elige el oficio.'); return; }
    setGenerando(true);
    setMsg(null);
    try {
      const r = await fetch('/api/rrhh/postulaciones/borradores-ia', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ familia, entidad_id: entidad || null, cantidad }) });
      const j = await r.json();
      if (!r.ok) setMsg(j.error ?? 'No se pudo generar.');
      else { setAbierto(j.borrador.id); setEdit(j.borrador.preguntas ?? []); }
      await cargar();
    } finally {
      setGenerando(false);
    }
  };
  const accion = async (b: Borrador, a: 'guardar' | 'aprobar' | 'descartar') => {
    setMsg(null);
    const r = await fetch('/api/rrhh/postulaciones/borradores-ia', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: b.id, accion: a, preguntas: edit, reemplazar }) });
    const j = await r.json();
    if (!r.ok) setMsg(j.error ?? 'No se pudo completar.');
    else setMsg(a === 'aprobar' ? 'Test aprobado y activado en el banco ' + (j.banco === 'empresa' ? 'de la empresa.' : 'general.') : a === 'descartar' ? 'Borrador descartado.' : 'Borrador guardado.');
    if (a !== 'guardar') setAbierto(null);
    await cargar();
  };
  const nomFam = (f: string) => familias.find((x) => x.familia === f)?.nombre ?? f;
  const nomEnt = (id: string | null) => (id ? entidades.find((x) => x.id === id)?.nombre ?? 'Empresa' : 'General (todas las empresas)');

  return (
    <div className="mt-4 space-y-3">
      <div className={card}>
        <p className="font-semibold">Generar test de un oficio con IA</p>
        <p className="mt-1 text-xs text-zinc-400">La IA propone de 8 a 10 preguntas. Queda como borrador: RRHH lo revisa y lo aprueba antes de que se use. Al aprobarlo, ese test queda fijo para el oficio.</p>
        {ia === false ? <p className="mt-2 rounded-lg border border-amber-400/30 bg-amber-950/30 p-2 text-xs text-amber-200">La IA no está configurada en el servidor (falta GEMINI_API_KEY). Mientras tanto puedes crear las preguntas a mano en «Banco de preguntas».</p> : null}
        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
          <label className="text-xs text-zinc-400">Oficio
            <select className={inp} value={familia} onChange={(e) => setFamilia(e.target.value)}>
              <option value="">Elige el oficio…</option>
              {familias.map((f) => <option key={f.familia} value={f.familia}>{f.nombre}</option>)}
            </select>
          </label>
          <label className="text-xs text-zinc-400">Banco destino
            <select className={inp} value={entidad} onChange={(e) => setEntidad(e.target.value)}>
              <option value="">General (todas las empresas)</option>
              {entidades.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
            </select>
          </label>
          <label className="text-xs text-zinc-400">Cantidad de preguntas
            <select className={inp} value={cantidad} onChange={(e) => setCantidad(Number(e.target.value))}>
              {[8, 9, 10].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
        </div>
        <button type="button" disabled={!familia || generando || ia === false} className={btn + ' mt-3 bg-violet-600 text-white disabled:opacity-40'} onClick={() => void generar()}>{generando ? 'Generando…' : '✨ Generar con IA'}</button>
        {msg ? <p className="mt-2 text-sm text-sky-200">{msg}</p> : null}
      </div>

      {lista.filter((b) => b.estado !== 'descartado').map((b) => (
        <div key={b.id} className={card}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold">{b.oficio || nomFam(b.familia)} · {nomEnt(b.entidad_id)}</p>
            <span className={'rounded-lg px-2 py-0.5 text-xs font-semibold ' + (b.estado === 'aprobado' ? 'bg-emerald-900/50 text-emerald-200' : 'bg-amber-900/50 text-amber-200')}>{b.estado === 'aprobado' ? 'Aprobado' : 'Borrador por revisar'}</span>
          </div>
          <p className="mt-1 text-xs text-zinc-500">{(b.preguntas ?? []).length} preguntas{b.modelo ? ' · ' + b.modelo : ''}</p>
          {b.estado === 'borrador' ? (
            <button type="button" className={btn + ' mt-2 border border-white/10 text-zinc-200'} onClick={() => { if (abierto === b.id) setAbierto(null); else { setAbierto(b.id); setEdit(JSON.parse(JSON.stringify(b.preguntas ?? []))); } }}>
              {abierto === b.id ? 'Cerrar revisión' : 'Revisar y editar'}
            </button>
          ) : null}
          {abierto === b.id && b.estado === 'borrador' ? (
            <div className="mt-3 space-y-3">
              {edit.map((q, i) => (
                <div key={i} className="rounded-xl border border-white/10 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <select className="rounded-lg border border-white/10 bg-zinc-950 px-2 py-1 text-xs" value={q.categoria} onChange={(e) => setEdit(edit.map((x, j) => (j === i ? { ...x, categoria: e.target.value as PreguntaB['categoria'] } : x)))}>
                      <option value="tecnica">Técnica</option>
                      <option value="seguridad">Seguridad</option>
                      <option value="actitud">Actitud</option>
                    </select>
                    <button type="button" className="text-xs text-rose-300" onClick={() => setEdit(edit.filter((_, j) => j !== i))}>Quitar pregunta</button>
                  </div>
                  <textarea className={inp} rows={2} value={q.enunciado} onChange={(e) => setEdit(edit.map((x, j) => (j === i ? { ...x, enunciado: e.target.value } : x)))} />
                  {q.opciones.map((o, k) => (
                    <label key={k} className="mt-1 flex items-center gap-2 text-xs">
                      <input type="radio" name={'c-' + b.id + '-' + i} checked={q.correcta === k} onChange={() => setEdit(edit.map((x, j) => (j === i ? { ...x, correcta: k } : x)))} />
                      <input className={inp + ' !mt-0'} value={o} onChange={(e) => setEdit(edit.map((x, j) => (j === i ? { ...x, opciones: x.opciones.map((y, m) => (m === k ? e.target.value : y)) } : x)))} />
                    </label>
                  ))}
                </div>
              ))}
              <label className="flex items-center gap-2 text-xs text-zinc-300">
                <input type="checkbox" checked={reemplazar} onChange={(e) => setReemplazar(e.target.checked)} />
                Al aprobar, reemplazar las preguntas actuales de este oficio en ese banco (si no, se agregan)
              </label>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={btn + ' border border-white/10 text-zinc-200'} onClick={() => void accion(b, 'guardar')}>Guardar cambios</button>
                <button type="button" className={btn + ' bg-emerald-600 text-white'} onClick={() => { if (window.confirm('¿Aprobar este test? Quedará activo para el oficio.')) void accion(b, 'aprobar'); }}>Aprobar y activar</button>
                <button type="button" className={btn + ' bg-rose-700 text-white'} onClick={() => void accion(b, 'descartar')}>Descartar</button>
              </div>
            </div>
          ) : null}
        </div>
      ))}
    </div>
  );
}
