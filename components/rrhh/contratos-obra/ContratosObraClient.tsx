'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  FileArchive,
  FileSpreadsheet,
  Loader2,
  MessageCircle,
  RefreshCw,
  Send,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import FirmaDigital from '@/app/registro/components/FirmaDigital';
import RrhhSubnavEnlaces from '@/components/rrhh/RrhhSubnavEnlaces';
import { apiUrl } from '@/lib/http/apiUrl';
import { parseExcelContratoObra, type FilaExcelContratoObra } from '@/lib/contratos-obra/excel';
import type { DatosEmpresaContrato, DatosObraContrato } from '@/lib/contratos-obra/tipos';

type EntidadOpt = { id: string; nombre: string | null; nombre_legal?: string | null; rif?: string | null };
type ProyectoOpt = { id: string; nombre: string | null; nombre_proyecto?: string | null; entidad_id?: string | null };
type ContratoFila = {
  id: string;
  nombre: string;
  cedula: string;
  email: string;
  whatsapp: string;
  estado_contrato: string;
  estado_etiqueta: string;
  categoria_contrato?: string | null;
  url_aceptacion?: string | null;
  wa_me?: string | null;
  correccion_mensaje?: string | null;
};

const card = 'rounded-2xl border border-white/[0.06] bg-white/[0.03] p-4 sm:p-5';
const inputClass =
  'w-full rounded-xl border border-white/[0.08] bg-black/50 px-3 py-2.5 text-sm text-white outline-none focus:border-amber-500/50';
const btn =
  'inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black uppercase disabled:opacity-40';

export default function ContratosObraClient() {
  const fileRef = useRef<HTMLInputElement>(null);
  const [entidades, setEntidades] = useState<EntidadOpt[]>([]);
  const [proyectos, setProyectos] = useState<ProyectoOpt[]>([]);
  const [entidadId, setEntidadId] = useState('');
  const [proyectoId, setProyectoId] = useState('');
  const [empresa, setEmpresa] = useState<DatosEmpresaContrato | null>(null);
  const [obra, setObra] = useState<DatosObraContrato | null>(null);
  const [contratos, setContratos] = useState<ContratoFila[]>([]);
  const [filas, setFilas] = useState<FilaExcelContratoObra[]>([]);
  const [archivo, setArchivo] = useState('');
  const [loading, setLoading] = useState(false);
  const [generando, setGenerando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [selEnvio, setSelEnvio] = useState<Record<string, boolean>>({});
  const [canalWa, setCanalWa] = useState(true);
  const [canalEmail, setCanalEmail] = useState(true);
  const [enviando, setEnviando] = useState(false);
  const [waLinks, setWaLinks] = useState<Array<{ id: string; nombre: string; wa_me?: string | null }>>([]);
  const [contraId, setContraId] = useState<string | null>(null);
  const [firmaRep, setFirmaRep] = useState<{ dataUrl: string } | null>(null);
  const [contrafirmando, setContrafirmando] = useState(false);

  const proyectosFiltrados = useMemo(
    () => (entidadId ? proyectos.filter((p) => p.entidad_id === entidadId) : proyectos),
    [proyectos, entidadId],
  );

  const cargar = useCallback(async (eid: string, pid: string) => {
    setLoading(true);
    try {
      const q = new URLSearchParams();
      if (pid) q.set('proyecto_id', pid);
      if (eid) q.set('entidad_id', eid);
      const r = await fetch(apiUrl(`/api/rrhh/contratos-obra?${q}`), { cache: 'no-store' });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? 'No se pudo cargar');
      setEntidades(j.entidades ?? []);
      setProyectos(j.proyectos ?? []);
      setEmpresa(j.empresa ?? null);
      setObra(j.obra ?? null);
      setContratos(j.contratos ?? []);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void cargar('', '');
  }, [cargar]);

  useEffect(() => {
    if (proyectoId) void cargar(entidadId, proyectoId);
  }, [proyectoId, entidadId, cargar]);

  const guardarContexto = async () => {
    if (!entidadId && !proyectoId) return;
    setGuardando(true);
    try {
      const r = await fetch(apiUrl('/api/rrhh/contratos-obra/contexto'), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entidad_id: entidadId || undefined,
          proyecto_id: proyectoId || undefined,
          empresa,
          obra,
        }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? 'No se guardó');
      setEmpresa(j.empresa ?? empresa);
      setObra(j.obra ?? obra);
      toast.success('Empresa y obra guardadas (reutilizables).');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setGuardando(false);
    }
  };

  const leerExcel = async (f: File) => {
    try {
      const buf = await f.arrayBuffer();
      const parsed = parseExcelContratoObra(buf, f.name);
      setFilas(parsed.filas);
      setArchivo(f.name);
      const mal = parsed.filas.filter((x) => x.errores.length).length;
      toast.success(`${parsed.filas.length} filas. ${mal ? `${mal} con errores.` : 'Listas para generar.'}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo leer el archivo');
    }
  };

  const generar = async () => {
    const ok = filas.filter((f) => f.errores.length === 0);
    if (!ok.length || !proyectoId) {
      toast.error('Elija obra y un Excel válido.');
      return;
    }
    setGenerando(true);
    try {
      const r = await fetch(apiUrl('/api/rrhh/contratos-obra/generar'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          proyecto_id: proyectoId,
          entidad_id: entidadId || undefined,
          trabajadores: ok,
        }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? 'No se generó');
      toast.success(j.aviso ?? 'Generado. Revise antes de enviar.');
      await cargar(entidadId, proyectoId);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setGenerando(false);
    }
  };

  const enviar = async () => {
    const ids = Object.entries(selEnvio)
      .filter(([, v]) => v)
      .map(([k]) => k);
    const usar = ids.length ? ids : contratos.map((c) => c.id);
    if (!usar.length) {
      toast.error('No hay contratos para enviar.');
      return;
    }
    setEnviando(true);
    try {
      const r = await fetch(apiUrl('/api/rrhh/contratos-obra/enviar'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contrato_ids: usar,
          canal_whatsapp: canalWa,
          canal_email: canalEmail,
          confirmar: true,
        }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? 'No se envió');
      setWaLinks(j.envios ?? []);
      toast.success('Lote marcado. Abra WhatsApp uno a uno; el correo usa Resend si está configurado.');
      await cargar(entidadId, proyectoId);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setEnviando(false);
    }
  };

  const contrafirmar = async () => {
    if (!contraId || !firmaRep?.dataUrl) {
      toast.error('Capture la firma del representante.');
      return;
    }
    setContrafirmando(true);
    try {
      const r = await fetch(apiUrl(`/api/rrhh/contratos-obra/${contraId}/contrafirmar`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ firma_png: firmaRep.dataUrl }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? 'No se contrafirmó');
      toast.success('Contrafirma registrada.');
      setContraId(null);
      setFirmaRep(null);
      await cargar(entidadId, proyectoId);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setContrafirmando(false);
    }
  };

  const setEmp = (k: keyof DatosEmpresaContrato, val: string) => {
    setEmpresa((prev) => (prev ? { ...prev, [k]: val } : prev));
  };
  const setObr = (k: keyof DatosObraContrato, val: string) => {
    setObra((prev) => (prev ? { ...prev, [k]: val } : prev));
  };

  return (
    <div className="min-h-screen bg-[#0A0A0F] text-white px-4 py-6 pb-24">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Link href="/rrhh" className="inline-flex items-center gap-1 text-xs text-zinc-500 hover:text-white">
              <ArrowLeft className="h-3.5 w-3.5" /> RRHH
            </Link>
            <h1 className="text-2xl font-black tracking-tight mt-1">Contrato por obra determinada</h1>
            <p className="text-sm text-zinc-500 mt-1">
              Plantillas CALIFICADO (USD 115) y AYUDANTE (USD 90). El envío nunca es automático.
            </p>
          </div>
          <RrhhSubnavEnlaces />
        </div>

        <section className={card}>
          <h2 className="text-sm font-bold mb-3">1. Empresa y obra (registros reutilizables)</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs text-zinc-400">
              Empresa
              <select
                className={`${inputClass} mt-1`}
                value={entidadId}
                onChange={(e) => {
                  setEntidadId(e.target.value);
                  setProyectoId('');
                }}
              >
                <option value="">— Elegir —</option>
                {entidades.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.nombre_legal || e.nombre}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs text-zinc-400">
              Obra
              <select
                className={`${inputClass} mt-1`}
                value={proyectoId}
                onChange={(e) => {
                  const p = proyectos.find((x) => x.id === e.target.value);
                  setProyectoId(e.target.value);
                  if (p?.entidad_id) setEntidadId(p.entidad_id);
                }}
              >
                <option value="">— Elegir —</option>
                {proyectosFiltrados.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nombre || p.nombre_proyecto}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {empresa ? (
            <div className="mt-4 grid gap-2 sm:grid-cols-2 text-xs">
              {(
                [
                  ['razonSocial', 'Razón social'],
                  ['domicilio', 'Domicilio'],
                  ['sector', 'Sector'],
                  ['municipio', 'Municipio'],
                  ['rif', 'RIF'],
                  ['rmOficina', 'RM oficina'],
                  ['rmFecha', 'RM fecha'],
                  ['rmNumero', 'RM N°'],
                  ['rmTomo', 'RM tomo'],
                  ['repNombre', 'Representante'],
                  ['repCedula', 'Cédula representante'],
                  ['repEstadoCivil', 'Estado civil representante'],
                  ['repCargo', 'Cargo'],
                ] as const
              ).map(([k, lab]) => (
                <label key={k} className="text-zinc-400">
                  {lab}
                  <input className={`${inputClass} mt-1`} value={String(empresa[k] ?? '')} onChange={(e) => setEmp(k, e.target.value)} />
                </label>
              ))}
            </div>
          ) : null}
          {obra ? (
            <div className="mt-4 grid gap-2 sm:grid-cols-2 text-xs">
              {(
                [
                  ['nombre', 'Nombre de la obra'],
                  ['fasesTecnicas', 'Fases técnicas (; separadas)'],
                  ['direccion', 'Dirección'],
                  ['expedienteNumero', 'N° expediente'],
                  ['sindicato', 'Sindicato'],
                  ['actaConvenioFecha', 'Fecha Acta Convenio'],
                ] as const
              ).map(([k, lab]) => (
                <label key={k} className="text-zinc-400">
                  {lab}
                  <input className={`${inputClass} mt-1`} value={String(obra[k] ?? '')} onChange={(e) => setObr(k, e.target.value)} />
                </label>
              ))}
            </div>
          ) : null}
          <button type="button" className={`${btn} mt-4 bg-amber-600 text-black`} disabled={guardando} onClick={() => void guardarContexto()}>
            {guardando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
            Guardar empresa y obra
          </button>
        </section>

        <section className={card}>
          <h2 className="text-sm font-bold mb-3">2. Excel / CSV de trabajadores</h2>
          <div className="flex flex-wrap gap-2">
            <a href={apiUrl('/api/rrhh/contratos-obra/plantilla')} className={`${btn} border border-emerald-500/40 text-emerald-100`}>
              <FileSpreadsheet className="h-3.5 w-3.5" /> Descargar plantilla
            </a>
            <button type="button" className={`${btn} border border-white/15`} onClick={() => fileRef.current?.click()}>
              <Upload className="h-3.5 w-3.5" /> Subir archivo
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void leerExcel(f);
              }}
            />
          </div>
          {archivo ? <p className="mt-2 text-xs text-zinc-500">{archivo} · {filas.length} filas</p> : null}
          {filas.length ? (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-zinc-500">
                  <tr>
                    <th className="py-1">Nombre</th>
                    <th>Cédula</th>
                    <th>Categoría</th>
                    <th>Errores</th>
                  </tr>
                </thead>
                <tbody>
                  {filas.map((f) => (
                    <tr key={f.filaExcel} className="border-t border-white/5">
                      <td className="py-1">
                        {f.nombre} {f.apellido}
                      </td>
                      <td>{f.cedula}</td>
                      <td>{f.categoria}</td>
                      <td className={f.errores.length ? 'text-amber-400' : 'text-emerald-400'}>
                        {f.errores.join(' · ') || 'OK'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
          <button
            type="button"
            className={`${btn} mt-4 bg-[#FF9500] text-black`}
            disabled={generando || !proyectoId || !filas.length}
            onClick={() => void generar()}
          >
            {generando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
            Generar contratos (sin enviar)
          </button>
        </section>

        <section className={card}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold">3. Contratos de la obra</h2>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={`${btn} border border-white/15`} onClick={() => void cargar(entidadId, proyectoId)}>
                <RefreshCw className="h-3.5 w-3.5" /> Actualizar
              </button>
              {proyectoId ? (
                <a href={apiUrl(`/api/rrhh/contratos-obra/zip?proyecto_id=${encodeURIComponent(proyectoId)}`)} className={`${btn} border border-sky-500/40 text-sky-100`}>
                  <FileArchive className="h-3.5 w-3.5" /> ZIP
                </a>
              ) : null}
            </div>
          </div>
          {loading ? <p className="mt-3 text-sm text-zinc-500">Cargando…</p> : null}
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-zinc-500">
                <tr>
                    <th className="py-1">Enviar</th>
                  <th>Trabajador</th>
                  <th>Estado</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {contratos.map((c) => (
                  <tr key={c.id} className="border-t border-white/5 align-top">
                    <td className="py-2">
                      <input
                        type="checkbox"
                        checked={Boolean(selEnvio[c.id])}
                        onChange={(e) => setSelEnvio((s) => ({ ...s, [c.id]: e.target.checked }))}
                      />
                    </td>
                    <td className="py-2">
                      <div className="font-semibold">{c.nombre}</div>
                      <div className="text-zinc-500">
                        {c.cedula} · {c.categoria_contrato}
                      </div>
                      {c.correccion_mensaje ? (
                        <div className="mt-1 text-amber-300">Corrección: {c.correccion_mensaje}</div>
                      ) : null}
                    </td>
                    <td className="py-2">{c.estado_etiqueta}</td>
                    <td className="py-2">
                      <div className="flex flex-wrap gap-1">
                        <a className="underline text-sky-300" href={apiUrl(`/api/rrhh/contratos-obra/${c.id}/pdf`)}>
                          <Download className="inline h-3 w-3" /> PDF
                        </a>
                        {c.wa_me ? (
                          <a className="underline text-emerald-300" href={c.wa_me} target="_blank" rel="noreferrer">
                            WhatsApp
                          </a>
                        ) : null}
                        {c.estado_contrato === 'firmado_por_trabajador' || c.estado_contrato === 'aceptado_digital' ? (
                          <button type="button" className="underline text-amber-300" onClick={() => setContraId(c.id)}>
                            Contrafirmar
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!contratos.length && proyectoId && !loading ? (
              <p className="py-6 text-center text-zinc-500">Aún no hay contratos en esta obra.</p>
            ) : null}
          </div>

          {contratos.length ? (
            <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-950/30 p-3 space-y-2">
              <p className="text-xs text-amber-100">
                Revisión antes de enviar. Nada se manda al generar. Marque canales y confirme.
              </p>
              <label className="flex items-center gap-2 text-xs">
                <input type="checkbox" checked={canalWa} onChange={(e) => setCanalWa(e.target.checked)} />
                WhatsApp (enlaces wa.me — usted los abre)
              </label>
              <label className="flex items-center gap-2 text-xs">
                <input type="checkbox" checked={canalEmail} onChange={(e) => setCanalEmail(e.target.checked)} />
                Correo (Resend, si hay RESEND_API_KEY)
              </label>
              <button type="button" className={`${btn} bg-emerald-600 text-black`} disabled={enviando} onClick={() => void enviar()}>
                {enviando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                Confirmar envío del lote
              </button>
              {waLinks.length ? (
                <ul className="text-xs space-y-1">
                  {waLinks.map((w) => (
                    <li key={w.id}>
                      {w.nombre}{' '}
                      {w.wa_me ? (
                        <a className="text-emerald-300 underline" href={w.wa_me} target="_blank" rel="noreferrer">
                          <MessageCircle className="inline h-3 w-3" /> Abrir WhatsApp
                        </a>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
        </section>

        {contraId ? (
          <section className={card}>
            <h2 className="text-sm font-bold mb-2">Contrafirma del representante</h2>
            <FirmaDigital value={firmaRep ? { dataUrl: firmaRep.dataUrl, eventId: 'rep', capturedAtIso: '' } : null} onChange={(v) => setFirmaRep(v ? { dataUrl: v.dataUrl } : null)} />
            <div className="mt-3 flex gap-2">
              <button type="button" className={`${btn} bg-amber-600 text-black`} disabled={contrafirmando} onClick={() => void contrafirmar()}>
                Guardar contrafirma
              </button>
              <button type="button" className={`${btn} border border-white/15`} onClick={() => setContraId(null)}>
                Cancelar
              </button>
            </div>
          </section>
        ) : null}
      </div>
    </div>
  );
}
