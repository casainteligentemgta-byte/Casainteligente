'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowLeft, Download, FileSpreadsheet, Loader2, Save, Upload, UserPlus } from 'lucide-react';
import { apiUrl } from '@/lib/http/apiUrl';
import { hrefFichaTrabajador } from '@/lib/rrhh/hrefTrabajadores';
import {
  ENCABEZADOS_PLANTILLA_REGISTRO,
  entradasDesdeHoja,
  type EntradaRegistro,
} from '@/lib/rrhh/registroTrabajadores';

type Cargo = { codigo: string; nombre: string; nivel: number; salario_diario_ves: number | null };
type Ent = { id: string; nombre: string };
type Proy = { id: string; nombre: string };

type Fila = {
  fila: number;
  nombre: string;
  cedula: string;
  tipo: string;
  cargo: string;
  entidad: string;
  obra: string;
  estado: 'ok' | 'error' | 'creado';
  errores: string[];
  avisos: string[];
  empleado_id?: string;
};

type Respuesta = { total: number; validas: number; creadas: number; con_error: number; resultados: Fila[] };

const btn = 'inline-flex min-h-[2.75rem] items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold';

export default function ImportarTrabajadoresClient() {
  const [cat, setCat] = useState<{ cargos: Cargo[]; entidades: Ent[]; proyectos: Proy[] } | null>(null);
  const [entradas, setEntradas] = useState<EntradaRegistro[]>([]);
  const [nombreArchivo, setNombreArchivo] = useState('');
  const [prev, setPrev] = useState<Respuesta | null>(null);
  const [guardado, setGuardado] = useState<Respuesta | null>(null);
  const [busy, setBusy] = useState<'leer' | 'prev' | 'guardar' | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const r = await fetch(apiUrl('/api/rrhh/trabajadores/registro'), { credentials: 'include', cache: 'no-store' });
        const j = await r.json();
        if (r.ok) setCat({ cargos: j.cargos ?? [], entidades: j.entidades ?? [], proyectos: j.proyectos ?? [] });
      } catch {
        /* la plantilla sale igual sin catálogos */
      }
    })();
  }, []);

  const descargarPlantilla = async (formato: 'xlsx' | 'csv') => {
    const XLSX = await import('xlsx');
    const ejemplo = [
      'Pedro José Pérez Rojas',
      'V-12345678',
      'obrero',
      '5.1',
      '',
      cat?.entidades[0]?.nombre ?? 'DIMAQUINAS',
      cat?.proyectos[0]?.nombre ?? '',
      '0414-1234567',
      '15/03/1990',
      'Pampatar, Nueva Esparta',
      'María Pérez (esposa)',
      '0412-7654321',
      'Banesco',
      'ahorro',
      '01340000000000000000',
      '',
      '07/01/2026',
      'paquete',
      'semanal',
      '',
      '',
    ];
    // La columna «Código de cargo» va como texto para que Excel no convierta «2.10» en «2.1».
    const ws = XLSX.utils.aoa_to_sheet([[...ENCABEZADOS_PLANTILLA_REGISTRO], ejemplo.map((v) => String(v))]);
    const colCodigo = ENCABEZADOS_PLANTILLA_REGISTRO.indexOf('Código de cargo');
    for (let fila = 0; fila < 500; fila++) {
      const ref = XLSX.utils.encode_cell({ r: fila, c: colCodigo });
      const celda = ws[ref] as { t: string; v: unknown; z?: string } | undefined;
      if (celda) {
        celda.t = 's';
        celda.v = String(celda.v ?? '');
        celda.z = '@';
      } else {
        ws[ref] = { t: 's', v: '', z: '@' };
      }
    }
    ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: 499, c: ENCABEZADOS_PLANTILLA_REGISTRO.length - 1 } });
    ws['!cols'] = ENCABEZADOS_PLANTILLA_REGISTRO.map((h) => ({ wch: Math.max(14, h.length + 2) }));
    if (formato === 'csv') {
      const csv = XLSX.utils.sheet_to_csv(ws);
      const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'plantilla_registro_trabajadores.csv';
      a.click();
      URL.revokeObjectURL(a.href);
      return;
    }
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Trabajadores');
    const codigos = XLSX.utils.aoa_to_sheet([
      ['Código', 'Cargo', 'Nivel', 'Bs./día vigente'],
      ...(cat?.cargos ?? []).map((c) => [c.codigo, c.nombre, c.nivel, c.salario_diario_ves ?? '']),
    ]);
    codigos['!cols'] = [{ wch: 10 }, { wch: 48 }, { wch: 8 }, { wch: 16 }];
    XLSX.utils.book_append_sheet(wb, codigos, 'Códigos de cargo');
    const listas = XLSX.utils.aoa_to_sheet([
      ['Entidades empleadoras', 'Obras'],
      ...Array.from({ length: Math.max(cat?.entidades.length ?? 0, cat?.proyectos.length ?? 0) }, (_, i) => [
        cat?.entidades[i]?.nombre ?? '',
        cat?.proyectos[i]?.nombre ?? '',
      ]),
    ]);
    listas['!cols'] = [{ wch: 36 }, { wch: 36 }];
    XLSX.utils.book_append_sheet(wb, listas, 'Entidades y obras');
    const ayuda = XLSX.utils.aoa_to_sheet([
      ['Columna', 'Qué poner'],
      ['Cédula', 'V o E + número, p. ej. V-12345678'],
      ['Tipo (obrero/oficina)', 'obrero (por defecto) u oficina'],
      ['Código de cargo', 'Obligatorio para obreros. Ver hoja «Códigos de cargo», p. ej. 2.1 o 5,1. La columna está en formato texto: no la cambies a número, porque Excel convierte 2.10 en 2.1'],
      ['Cargo oficina', 'Personal de oficina: nombre del cargo. En obreros es opcional: si lo pones, se compara con el código'],
      ['Entidad empleadora', 'Nombre exacto como aparece en la hoja «Entidades y obras»'],
      ['Obra', 'Opcional. Nombre exacto de la obra'],
      ['Fechas', 'dd/mm/aaaa. La fecha de ingreso es obligatoria'],
      ['Modalidad', 'paquete (por defecto en obreros), convención o ley (por defecto en oficina)'],
      ['Frecuencia de pago', 'semanal (por defecto en obreros), quincenal (por defecto en oficina) o mensual'],
      ['Salario mensual oficina', 'Obligatorio para personal de oficina'],
    ]);
    ayuda['!cols'] = [{ wch: 26 }, { wch: 80 }];
    XLSX.utils.book_append_sheet(wb, ayuda, 'Instrucciones');
    XLSX.writeFile(wb, 'plantilla_registro_trabajadores.xlsx');
  };

  const enviar = async (filas: EntradaRegistro[], guardar: boolean) => {
    setBusy(guardar ? 'guardar' : 'prev');
    setError(null);
    try {
      const r = await fetch(apiUrl('/api/rrhh/trabajadores/registro/importar'), {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filas, guardar }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'No se pudo validar el archivo');
      if (guardar) setGuardado(j as Respuesta);
      else setPrev(j as Respuesta);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error');
    } finally {
      setBusy(null);
    }
  };

  const leerArchivo = async (f: File) => {
    setBusy('leer');
    setError(null);
    setPrev(null);
    setGuardado(null);
    setNombreArchivo(f.name);
    try {
      const XLSX = await import('xlsx');
      const buf = await f.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array', cellDates: false });
      const hoja =
        wb.Sheets[wb.SheetNames.find((n) => /trabajador/i.test(n)) ?? wb.SheetNames[0]!]!;
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(hoja, { defval: '', raw: false });
      const ent = entradasDesdeHoja(rows);
      if (!ent.length) {
        setError('No encontré trabajadores. Revisa que la primera fila tenga los encabezados de la plantilla.');
        setEntradas([]);
        return;
      }
      setEntradas(ent);
      await enviar(ent, false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo leer el archivo');
    } finally {
      setBusy(null);
    }
  };

  const filas = guardado?.resultados ?? prev?.resultados ?? [];

  return (
    <div className="min-h-screen bg-[#0a0a0f] pb-28 text-zinc-100">
      <div className="mx-auto max-w-5xl px-4 pt-6">
        <Link href="/rrhh/trabajadores" className="mb-3 inline-flex items-center gap-1.5 text-xs font-semibold text-sky-300">
          <ArrowLeft className="h-3.5 w-3.5" /> Trabajadores
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="flex items-center gap-2 text-2xl font-bold">
            <FileSpreadsheet className="h-7 w-7 text-emerald-300" /> Importar trabajadores
          </h1>
          <Link href="/rrhh/trabajadores/nuevo" className={`${btn} border border-white/10 text-zinc-200`}>
            <UserPlus className="h-4 w-4" /> Uno por uno
          </Link>
        </div>
        <p className="mt-1 text-sm text-zinc-400">
          Descarga la plantilla, llénala y súbela. Antes de guardar verás cada fila con sus errores. Solo se guardan las filas
          válidas.
        </p>

        <section className="mt-4 grid gap-3 rounded-2xl border border-white/10 bg-zinc-900/40 p-4 sm:grid-cols-2">
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void descargarPlantilla('xlsx')} className={`${btn} bg-sky-700 text-white`}>
              <Download className="h-4 w-4" /> Plantilla Excel
            </button>
            <button type="button" onClick={() => void descargarPlantilla('csv')} className={`${btn} border border-white/10`}>
              <Download className="h-4 w-4" /> Plantilla CSV
            </button>
          </div>
          <label className={`${btn} cursor-pointer border border-dashed border-emerald-400/50 text-emerald-200`}>
            {busy === 'leer' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
            {nombreArchivo || 'Subir Excel o CSV'}
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void leerArchivo(f);
                e.target.value = '';
              }}
            />
          </label>
        </section>

        {error ? <p className="mt-4 text-sm text-rose-300">{error}</p> : null}
        {busy === 'prev' ? <p className="mt-4 text-sm text-zinc-400">Validando filas…</p> : null}

        {prev || guardado ? (
          <section className="mt-4">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {guardado ? (
                <span className="rounded-full bg-emerald-950/50 px-3 py-1 font-bold text-emerald-200">
                  Guardados: {guardado.creadas}
                </span>
              ) : (
                <span className="rounded-full bg-emerald-950/50 px-3 py-1 font-bold text-emerald-200">
                  Listas para guardar: {prev?.validas ?? 0}
                </span>
              )}
              <span className="rounded-full bg-rose-950/50 px-3 py-1 font-bold text-rose-200">
                Con errores: {(guardado ?? prev)?.con_error ?? 0}
              </span>
              <span className="text-zinc-500">Total: {(guardado ?? prev)?.total ?? 0}</span>
            </div>

            <ul className="mt-3 space-y-2">
              {filas.map((f) => (
                <li
                  key={f.fila}
                  className={`rounded-xl border p-3 text-sm ${
                    f.estado === 'error'
                      ? 'border-rose-400/40 bg-rose-950/20'
                      : f.estado === 'creado'
                        ? 'border-emerald-400/40 bg-emerald-950/20'
                        : 'border-white/10 bg-white/[0.03]'
                  }`}
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="font-semibold">
                      <span className="mr-2 text-[11px] text-zinc-500">Fila {f.fila}</span>
                      {f.nombre || '(sin nombre)'}
                    </p>
                    <span className="text-[11px] font-bold uppercase">
                      {f.estado === 'error' ? (
                        <span className="text-rose-300">Con errores</span>
                      ) : f.estado === 'creado' ? (
                        <span className="text-emerald-300">Guardado</span>
                      ) : (
                        <span className="text-emerald-300">OK</span>
                      )}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-zinc-400">
                    {f.cedula || '—'} · {f.tipo === 'oficina' ? 'Oficina' : 'Obrero'} · {f.cargo || '—'} · {f.entidad || '—'}
                    {f.obra ? ` · ${f.obra}` : ''}
                  </p>
                  {f.errores.length ? (
                    <ul className="mt-1 text-xs text-rose-200">
                      {f.errores.map((x) => (
                        <li key={x}>• {x}</li>
                      ))}
                    </ul>
                  ) : null}
                  {f.avisos.length ? (
                    <ul className="mt-1 text-xs text-amber-200">
                      {f.avisos.map((x) => (
                        <li key={x}>• {x}</li>
                      ))}
                    </ul>
                  ) : null}
                  {f.empleado_id ? (
                    <Link href={hrefFichaTrabajador(f.empleado_id)} className="mt-1 inline-block text-xs text-sky-300 underline">
                      Ver ficha
                    </Link>
                  ) : null}
                </li>
              ))}
            </ul>

            {!guardado && prev ? (
              <button
                type="button"
                disabled={busy === 'guardar' || prev.validas === 0}
                onClick={() => void enviar(entradas, true)}
                className="mt-4 flex min-h-[3.25rem] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 text-sm font-black uppercase text-white disabled:opacity-50"
              >
                {busy === 'guardar' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                Guardar {prev.validas} trabajador{prev.validas === 1 ? '' : 'es'}
              </button>
            ) : null}
            {guardado ? (
              <div className="mt-4 flex flex-wrap gap-2">
                <Link href="/rrhh/trabajadores" className={`${btn} bg-sky-700 text-white`}>
                  Ir al listado
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setGuardado(null);
                    setPrev(null);
                    setEntradas([]);
                    setNombreArchivo('');
                  }}
                  className={`${btn} border border-white/10`}
                >
                  Importar otro archivo
                </button>
              </div>
            ) : null}
          </section>
        ) : null}
      </div>
    </div>
  );
}
