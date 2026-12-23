'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { FileText, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import { apiUrl } from '@/lib/http/apiUrl';
import { AVISO_CARGO_SIN_CODIGO, cargoOficialPorCodigo } from '@/lib/constants/cargosObreros';
import { fetchCuadroContratados, type FilaNominaContratado } from '@/lib/nomina/fetchCuadroContratados';
import type { ResultadoSemanaObra } from '@/lib/nomina/calcularSemanaObra';
import { previewItemsNomina, type PreviewItemNomina } from '@/lib/nomina/persistirSemanaObra';
import {
  type ClasePagoObra,
  inferirClasePagoObra,
  type RachaQuinta,
  semanaAdicionalFijaUsd,
  TASA_ANCLA_CESTA_BCV,
} from '@/lib/nomina/reglasPagoObra';
import { domingoDeSemanaIso, lunesDeSemanaIso } from '@/lib/nomina/semanaIsoNomina';
import { aplicarPrefillAFilas, type PrefillNominaFila } from '@/lib/rrhh/asistencia/prefillNomina';
import { hrefCierreSemanal } from '@/lib/rrhh/hrefTrabajadores';
import { useTasaBcvHoy } from '@/lib/contabilidad/useTasaBcvHoy';
import { periodoEditable } from '@/lib/nomina/cicloPeriodoNomina';
import RecibosPeriodoPanel from '@/components/nomina/RecibosPeriodoPanel';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

type FilaUi = {
  empleadoId: string;
  nombres: string;
  apellidos: string;
  cedula: string;
  cargoCodigo: string | null;
  cargoNombre: string | null;
  clase: ClasePagoObra;
  dias: number;
  incluirAdelanto: boolean;
  /** Cl. SEXTA c): complemento de alimentación potestativo; `false` = no se otorga esta semana. */
  otorgarBono?: boolean;
  /** Arreglo pactado en el contrato (USD). Sin valor: monto por defecto de la clase. */
  sobreUsd?: number | null;
  mensualUsd?: number | null;
  /** `false`: el contrato firmado aún no se cargó. */
  contratoCargado?: boolean;
  horasExtra?: number;
  horasNocturnas?: number;
  diasFeriadoTrabajados?: number;
  diasDescansoTrabajado?: number;
};

type ItemGuardado = {
  id: string;
  empleado_id: string;
  tipo: string;
  clase?: string | null;
  dias_laborados?: number | null;
  horas_extra?: number | null;
  horas_nocturnas?: number | null;
  dias_feriado_trabajados?: number | null;
  dias_descanso_trabajado?: number | null;
  snapshot?: unknown;
};

type PeriodoGuardado = {
  id: string;
  estado?: string | null;
  tasa_bcv_pago?: number | string | null;
  tasa_bcv_fecha?: string | null;
  ci_nomina_obra_items?: ItemGuardado[] | null;
};

type Props = {
  proyectoModuloId: string;
  nombreObra?: string | null;
};

/** Cl. SÉPTIMA del trabajador: racha de semanas seguidas y quintas acumuladas para el finiquito. */
function QuintaSemanaEstado({ p, clase }: { p: PreviewItemNomina; clase: ClasePagoObra }) {
  const monto = semanaAdicionalFijaUsd(clase);
  const acumuladas = p.quintas_acumuladas ?? (p.toca_adelanto ? 1 : 0);
  return (
    <div data-nomina-quinta className="w-full text-[11px] leading-snug">
      {p.toca_adelanto ? (
        <div data-nomina-quinta-causa className="font-semibold text-amber-200">
          Completó 4 semanas seguidas: se causa 1 quinta (USD {monto}).
        </div>
      ) : p.racha != null ? (
        <div data-nomina-racha className="text-zinc-400">
          {p.racha > 0
            ? `Racha: ${p.racha} de 4 semanas seguidas (faltan ${p.faltan_para_quinta ?? 4 - (p.racha % 4)}).`
            : 'Esta semana no cuenta (menos de 3 días): la racha vuelve a cero.'}
        </div>
      ) : null}
      {acumuladas > 0 ? (
        <div data-nomina-quintas-acumuladas className="text-emerald-300/90">
          Quintas acumuladas: {acumuladas} · USD {(acumuladas * monto).toFixed(2)}, se pagan al finiquito.
        </div>
      ) : null}
    </div>
  );
}

function uuidEmpleado(id: string): string | null {
  if (id.startsWith('express-')) return null;
  return /^[0-9a-f-]{36}$/i.test(id) ? id : null;
}

function fmtUsd(n: number) {
  return n.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2 });
}
function fmtVes(n: number) {
  return `Bs. ${n.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function triggerBlobDownload(blob: Blob, nombre: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.target = '_blank';
  a.download = nombre;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

async function descargarPdf(payload: unknown, nombre: string) {
  try {
    const res = await fetch(apiUrl('/api/rrhh/nomina/recibo'), {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      triggerBlobDownload(await res.blob(), nombre);
      return;
    }
  } catch {
    /* preview local */
  }
  const body = payload as { meta: import('@/lib/nomina/ReciboNominaObraPdf').MetaReciboNomina; calc: ResultadoSemanaObra };
  const { createElement } = await import('react');
  const { pdf } = await import('@react-pdf/renderer');
  const { ReciboNominaObraPdf } = await import('@/lib/nomina/ReciboNominaObraPdf');
  const node = createElement(ReciboNominaObraPdf, { meta: body.meta, calc: body.calc });
  const blob = await pdf(node as Parameters<typeof pdf>[0]).toBlob();
  triggerBlobDownload(blob, nombre);
}

export default function NominaSemanalObra({ proyectoModuloId, nombreObra }: Props) {
  const supabase = useMemo(() => {
    try {
      return createClient();
    } catch {
      return null;
    }
  }, []);
  const hoyIso = new Date().toISOString().slice(0, 10);
  const { tasa: tasaHoy } = useTasaBcvHoy(hoyIso);

  const [semana, setSemana] = useState(() => lunesDeSemanaIso(hoyIso));
  const [tasaBcv, setTasaBcv] = useState('');
  const [filas, setFilas] = useState<FilaUi[]>([]);
  const [cargando, setCargando] = useState(true);
  const [previews, setPreviews] = useState<PreviewItemNomina[] | null>(null);
  const [itemIds, setItemIds] = useState<Record<string, string>>({});
  const [trabajando, setTrabajando] = useState(false);
  const [avisoMigracion, setAvisoMigracion] = useState<string | null>(null);
  /** Semana ya guardada: se reabre con lo cargado (días, clase, tasa y recibos). */
  const [guardada, setGuardada] = useState<{ estado: string; id: string } | null>(null);

  useEffect(() => {
    if (tasaHoy && !tasaBcv) setTasaBcv(String(tasaHoy));
  }, [tasaHoy, tasaBcv]);

  const loadContratados = useCallback(async () => {
    setCargando(true);
    try {
      const stub =
        !supabase ||
        /example\.supabase\.co|your-project-url/i.test(process.env.NEXT_PUBLIC_SUPABASE_URL || '');
      if (stub) {
        setFilas([]);
        return;
      }
      const data = await Promise.race([
        fetchCuadroContratados(supabase, { proyectoModuloId }),
        new Promise<never>((_, rej) => {
          window.setTimeout(() => rej(new Error('timeout-contratados')), 4000);
        }),
      ]);
      const next: FilaUi[] = [];
      const finSemana = domingoDeSemanaIso(semana);
      for (const f of data as FilaNominaContratado[]) {
        const eid = uuidEmpleado(f.id);
        if (!eid) continue;
        // Entra a la nómina desde su fecha de ingreso.
        if (f.fechaIngreso && f.fechaIngreso > finSemana) continue;
        next.push({
          empleadoId: eid,
          nombres: f.nombres,
          apellidos: f.apellidos,
          cedula: f.cedula,
          cargoCodigo: f.cargoCodigo,
          cargoNombre: f.cargoNombre,
          clase: inferirClasePagoObra(f.cargoCodigo, f.cargoNombre),
          dias: 5,
          incluirAdelanto: true,
          sobreUsd: f.arregloSemanalUsd ?? null,
          mensualUsd: f.arregloMensualUsd ?? null,
          contratoCargado: f.contratoCargado,
        });
      }

      // Si la semana ya se guardó, se reabre tal como quedó.
      let previosGuardados: PreviewItemNomina[] | null = null;
      let idsGuardados: Record<string, string> = {};
      let estadoGuardado: { estado: string; id: string } | null = null;
      try {
        const res = await fetch(
          apiUrl(
            `/api/rrhh/nomina/semana?proyecto_id=${encodeURIComponent(proyectoModuloId)}&semana=${encodeURIComponent(semana)}`,
          ),
          { credentials: 'include', cache: 'no-store' },
        );
        const j = (await res.json().catch(() => ({}))) as {
          periodo?: PeriodoGuardado | null;
          rachas?: Record<string, RachaQuinta>;
        };
        const rachas = res.ok ? j.rachas ?? {} : {};
        const periodo = res.ok ? j.periodo ?? null : null;
        if (periodo) {
          const items = periodo.ci_nomina_obra_items ?? [];
          estadoGuardado = { estado: String(periodo.estado ?? 'abierto'), id: String(periodo.id) };
          const tasaGuardada = Number(periodo.tasa_bcv_pago);
          if (Number.isFinite(tasaGuardada) && tasaGuardada > 0) setTasaBcv(String(tasaGuardada));
          const porEmpleado: Record<string, { semanal?: ItemGuardado; adelanto?: ItemGuardado }> = {};
          for (const it of items) {
            const k = String(it.empleado_id);
            porEmpleado[k] = porEmpleado[k] ?? {};
            if (it.tipo === 'adelanto_prestaciones') porEmpleado[k].adelanto = it;
            else porEmpleado[k].semanal = it;
            idsGuardados[`${k}:${it.tipo}`] = String(it.id);
          }
          for (const f of next) {
            const g = porEmpleado[f.empleadoId];
            if (!g?.semanal) continue;
            f.dias = Math.max(0, Math.min(5, Number(g.semanal.dias_laborados) || 0));
            const claseGuardada = g.semanal.clase;
            if (claseGuardada === 'ayudante' || claseGuardada === 'clasificado') f.clase = claseGuardada;
            f.incluirAdelanto = Boolean(g.adelanto);
            f.otorgarBono = (g.semanal.snapshot as { bonoOtorgado?: boolean } | undefined)?.bonoOtorgado !== false;
            f.horasExtra = Number(g.semanal.horas_extra) || 0;
            f.horasNocturnas = Number(g.semanal.horas_nocturnas) || 0;
            f.diasFeriadoTrabajados = Number(g.semanal.dias_feriado_trabajados) || 0;
            f.diasDescansoTrabajado = Number(g.semanal.dias_descanso_trabajado) || 0;
          }
          previosGuardados = next
            .filter((f) => porEmpleado[f.empleadoId]?.semanal?.snapshot)
            .map((f) => {
              const g = porEmpleado[f.empleadoId]!;
              const r = rachas[f.empleadoId];
              return {
                empleado_id: f.empleadoId,
                semanas_trabajadas_previas: r && r.racha > 0 ? r.racha - 1 : 0,
                toca_adelanto: r ? r.tocaEstaSemana : Boolean(g.adelanto),
                racha: r?.racha,
                faltan_para_quinta: r?.faltan,
                quintas_acumuladas: r?.quintasAcumuladas,
                semanal: g.semanal!.snapshot as PreviewItemNomina['semanal'],
                adelanto: (g.adelanto?.snapshot as PreviewItemNomina['semanal'] | undefined) ?? null,
              };
            });
          const sinFila = Object.keys(porEmpleado).filter((id) => !next.some((f) => f.empleadoId === id));
          if (sinFila.length > 0) {
            toast.message(
              `${sinFila.length} trabajador(es) de la semana guardada ya no aparecen como contratados en esta obra; sus recibos guardados se conservan.`,
            );
          }
        }
      } catch {
        /* sin semana guardada: se arma desde cero */
      }

      if (!estadoGuardado) {
        try {
          const asis = await fetch(
            apiUrl(
              `/api/rrhh/asistencia/semana?proyecto_id=${encodeURIComponent(proyectoModuloId)}&semana=${encodeURIComponent(semana)}`,
            ),
            { credentials: 'include', cache: 'no-store' },
          );
          const aj = (await asis.json().catch(() => ({}))) as {
            trabajadores?: Array<{ id: string; prefill?: PrefillNominaFila }>;
          };
          if (asis.ok && Array.isArray(aj.trabajadores)) {
            const prefill: PrefillNominaFila[] = aj.trabajadores
              .map((t) => t.prefill)
              .filter((p): p is PrefillNominaFila => Boolean(p));
            if (prefill.some((p) => p.fuente === 'asistencia')) {
              const conPrefill = aplicarPrefillAFilas(next, prefill);
              next.splice(0, next.length, ...conPrefill);
            }
          }
        } catch {
          /* asistencia opcional: se queda en 5 días */
        }
      }

      setFilas(next);
      setGuardada(estadoGuardado);
      setPreviews(previosGuardados && previosGuardados.length > 0 ? previosGuardados : null);
      setItemIds(idsGuardados);
    } catch (e) {
      if (!(e instanceof Error && e.message === 'timeout-contratados')) {
        toast.error(e instanceof Error ? e.message : 'No se cargaron contratados.');
      }
      setFilas([]);
    } finally {
      setCargando(false);
    }
  }, [proyectoModuloId, supabase, semana]);

  useEffect(() => {
    setPreviews(null);
    setItemIds({});
    setGuardada(null);
    void loadContratados();
  }, [loadContratados, semana]);

  const tasaNum = Number(String(tasaBcv).replace(',', '.'));
  const editable = periodoEditable(guardada?.estado);

  function previewLocal(): PreviewItemNomina[] {
    return previewItemsNomina({
      items: filas.map((f) => ({
        empleado_id: f.empleadoId,
        clase: f.clase,
        dias_laborados: f.dias,
        cargo_codigo: f.cargoCodigo,
        cargo_nombre: f.cargoNombre,
        incluir_adelanto: f.incluirAdelanto,
        otorgar_bono: f.otorgarBono !== false,
        sobre_usd: f.sobreUsd,
        mensual_usd: f.mensualUsd,
        horas_extra: f.horasExtra ?? 0,
        horas_nocturnas: f.horasNocturnas ?? 0,
        dias_feriado_trabajados: f.diasFeriadoTrabajados ?? 0,
        dias_descanso_trabajado: f.diasDescansoTrabajado ?? 0,
      })),
      previasPorEmpleado: {},
      tasaBcvPago: tasaNum,
      tasaAnclaCestaBcv: TASA_ANCLA_CESTA_BCV,
      tasaBcvFecha: hoyIso,
    });
  }

  async function calcular(guardar: boolean, marcarPagado = false) {
    let reabrir = false;
    if (guardar && guardada?.estado === 'pagado' && !marcarPagado) {
      if (!window.confirm('Esta semana ya está marcada como pagada. ¿Volver a guardarla con estos datos?')) return;
      reabrir = true;
    }
    if (!Number.isFinite(tasaNum) || tasaNum <= 0) {
      toast.error('Indica la tasa BCV del viernes.');
      return;
    }
    if (filas.length === 0) {
      toast.error('No hay obreros en la semana.');
      return;
    }
    setTrabajando(true);
    setAvisoMigracion(null);
    try {
      const res = await fetch(apiUrl('/api/rrhh/nomina/semana'), {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          proyecto_id: proyectoModuloId,
          semana_inicio: semana,
          tasa_bcv_pago: tasaNum,
          preview: !guardar,
          guardar,
          marcar_pagado: guardar && marcarPagado,
          reabrir,
          items: filas.map((f) => ({
            empleado_id: f.empleadoId,
            clase: f.clase,
            dias_laborados: f.dias,
            cargo_codigo: f.cargoCodigo,
            cargo_nombre: f.cargoNombre,
            incluir_adelanto: f.incluirAdelanto,
            otorgar_bono: f.otorgarBono !== false,
            horas_extra: f.horasExtra ?? 0,
            horas_nocturnas: f.horasNocturnas ?? 0,
            dias_feriado_trabajados: f.diasFeriadoTrabajados ?? 0,
            dias_descanso_trabajado: f.diasDescansoTrabajado ?? 0,
          })),
        }),
      });
      const j = (await res.json().catch(() => ({}))) as {
        error?: string;
        code?: string;
        items?: PreviewItemNomina[];
        previews?: PreviewItemNomina[];
        item_ids?: Record<string, string>;
        periodo_id?: string;
      };
      if (!res.ok) {
        const mig = j.code === 'MIGRATION_333' || /migración 333/i.test(j.error ?? '');
        if (mig) setAvisoMigracion(j.error ?? 'Migración 333 pendiente.');
        if (guardar) {
          // Un guardado fallido nunca se presenta como hecho.
          toast.error(j.error ?? 'No se pudo guardar la semana.');
          return;
        }
        setPreviews(j.previews ?? j.items ?? previewLocal());
        toast.message('Cálculo hecho en este equipo (el servidor no respondió). Revise antes de guardar.');
        return;
      }
      const list = j.previews ?? j.items ?? null;
      setPreviews(list);
      if (j.item_ids) setItemIds(j.item_ids);
      if (guardar) {
        setGuardada({
          estado: marcarPagado || reabrir ? 'pagado' : 'calculado',
          id: j.periodo_id ?? guardada?.id ?? '',
        });
        toast.success(marcarPagado ? 'Semana guardada y marcada como pagada.' : 'Semana calculada y guardada.');
      } else if (list) toast.success('Cálculo listo. Revise asignaciones, recargos y deducciones.');
    } catch (e) {
      if (guardar) {
        toast.error(e instanceof Error ? `No se pudo guardar: ${e.message}` : 'No se pudo guardar la semana.');
      } else {
        try {
          setPreviews(previewLocal());
          toast.message('Cálculo hecho en este equipo (sin conexión con el servidor). Revise antes de guardar.');
        } catch {
          toast.error(e instanceof Error ? e.message : 'Error de red.');
        }
      }
    } finally {
      setTrabajando(false);
    }
  }

  function previewDe(empleadoId: string): PreviewItemNomina | undefined {
    return previews?.find((p) => p.empleado_id === empleadoId);
  }

  async function pdfDe(fila: FilaUi, cara: 'legal' | 'patio' | 'adelanto', calc: ResultadoSemanaObra) {
    try {
      await descargarPdf(
        {
          cara,
          meta: {
            cara,
            empresa: 'DIMAQUINAS / Casa Inteligente C.A.',
            obra: nombreObra ?? '',
            trabajadorNombre: `${fila.nombres} ${fila.apellidos}`.trim(),
            trabajadorCedula: fila.cedula,
            cargoOficio: [fila.cargoCodigo, fila.cargoNombre].filter(Boolean).join(' '),
            formaPago: 'transferencia_bs',
            semanaInicio: semana,
            semanaFin: domingoDeSemanaIso(semana),
            firmanteNombre: `${fila.nombres} ${fila.apellidos}`.trim(),
          },
          calc,
        },
        `recibo-${cara}-${fila.cedula.replace(/\s/g, '')}.pdf`,
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'PDF no generado.');
    }
  }

  return (
    <section className="mt-6 rounded-2xl border border-emerald-500/20 bg-emerald-950/15 p-5">
      <div className="flex gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/10">
          <Wallet className="h-5 w-5 text-emerald-400" aria-hidden />
        </div>
        <div>
          <h2 className="text-sm font-bold uppercase tracking-wide text-emerald-100">Nómina semanal</h2>
          <p className="mt-0.5 text-xs text-zinc-500">
            Cl. SEXTA: salario del oficio + cesta ticket + complemento de alimentación. Recargos LOTTT/CCT
            (extra, nocturno, feriado/descanso) y deducciones IVSS/RPE/FAOV se calculan al pulsar Calcular.
            Un admin aprueba para congelar montos y tasa BCV y emitir recibos. Cl. SÉPTIMA: cada 4 semanas
            seguidas nace una quinta (se paga al finiquito). Días prefijados desde asistencia.
          </p>
          <a
            href={hrefCierreSemanal({ proyectoId: proyectoModuloId, semana })}
            className="mt-2 inline-block text-xs font-semibold text-emerald-300 underline"
          >
            Ver cierre semanal de asistencia
          </a>
        </div>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <label className="space-y-1 text-xs font-semibold text-zinc-400">
          Lunes de la semana
          <Input
            type="date"
            value={semana}
            onChange={(e) => setSemana(lunesDeSemanaIso(e.target.value || hoyIso))}
            className="mt-1 border-white/15 bg-zinc-950 text-white"
          />
        </label>
        <label className="space-y-1 text-xs font-semibold text-zinc-400">
          Tasa BCV del pago (Bs/USD)
          <Input
            inputMode="decimal"
            value={tasaBcv}
            disabled={!editable}
            onChange={(e) => setTasaBcv(e.target.value)}
            placeholder="Ej. 200,00"
            className="mt-1 border-white/15 bg-zinc-950 text-white"
          />
        </label>
        <div className="flex items-end gap-2">
          <Button type="button" variant="outline" disabled={trabajando || cargando || !editable} onClick={() => void calcular(false)}>
            Calcular
          </Button>
          <Button type="button" disabled={trabajando || cargando || !editable} onClick={() => void calcular(true)}>
            Guardar semana
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={trabajando || cargando || guardada?.estado !== 'aprobado' || !guardada.id}
            onClick={() => {
              if (
                !window.confirm(
                  '¿Marcar esta semana como pagada? Solo después de aprobar. Los montos no cambian.',
                )
              ) {
                return;
              }
              void (async () => {
                setTrabajando(true);
                try {
                  const res = await fetch(apiUrl('/api/rrhh/nomina/periodo/estado'), {
                    method: 'POST',
                    credentials: 'include',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ periodo_id: guardada?.id, hacia: 'pagado' }),
                  });
                  const j = (await res.json().catch(() => ({}))) as { error?: string };
                  if (!res.ok) {
                    toast.error(j.error ?? 'No se pudo marcar como pagada.');
                    return;
                  }
                  setGuardada((g) => (g ? { ...g, estado: 'pagado' } : g));
                  toast.success('Semana marcada como pagada.');
                } finally {
                  setTrabajando(false);
                }
              })();
            }}
          >
            Marcar pagada
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={trabajando || cargando || guardada?.estado !== 'calculado' || !guardada.id}
            onClick={() => {
              if (
                !window.confirm(
                  '¿Aprobar esta nómina? Solo admin/super_admin. Los montos y la tasa BCV quedan congelados y se generan los recibos.',
                )
              ) {
                return;
              }
              void (async () => {
                setTrabajando(true);
                try {
                  const res = await fetch(apiUrl('/api/rrhh/nomina/periodo/estado'), {
                    method: 'POST',
                    credentials: 'include',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ periodo_id: guardada?.id, hacia: 'aprobado' }),
                  });
                  const j = (await res.json().catch(() => ({}))) as { error?: string; warning?: string };
                  if (!res.ok) {
                    toast.error(j.error ?? 'No se pudo aprobar.');
                    return;
                  }
                  if (j.warning) toast.message(j.warning);
                  setGuardada((g) => (g ? { ...g, estado: 'aprobado' } : g));
                  toast.success('Nómina aprobada. Recibos generados.');
                } finally {
                  setTrabajando(false);
                }
              })();
            }}
          >
            Aprobar (admin)
          </Button>
        </div>
      </div>

      {guardada ? (
        <p
          className={`mt-3 rounded-lg border px-3 py-2 text-sm ${
            guardada.estado === 'pagado' || guardada.estado === 'aprobado'
              ? 'border-emerald-500/30 bg-emerald-950/30 text-emerald-100'
              : 'border-sky-500/30 bg-sky-950/30 text-sky-100'
          }`}
        >
          {guardada.estado === 'pagado'
            ? 'Semana pagada. Montos congelados.'
            : guardada.estado === 'aprobado'
              ? 'Semana aprobada: montos y tasa BCV congelados. Recibos listos para enviar a mano.'
              : guardada.estado === 'calculado'
                ? 'Semana calculada. Revise recargos y deducciones; un admin debe aprobar para congelar y emitir recibos.'
                : 'Semana en borrador. Calcule y guarde.'}
        </p>
      ) : null}

      {avisoMigracion ? (
        <p className="mt-3 rounded-lg border border-amber-500/30 bg-amber-950/40 px-3 py-2 text-sm text-amber-100">
          {avisoMigracion} El cálculo en pantalla y los PDF de preview sí funcionan.
        </p>
      ) : null}

      {!cargando && filas.some((f) => f.contratoCargado === false) ? (
        <p className="mt-3 rounded-lg border border-amber-500/30 bg-amber-950/40 px-3 py-2 text-sm text-amber-100">
          {filas.filter((f) => f.contratoCargado === false).length} trabajador(es) sin contrato firmado cargado. Puede
          pagarles; cargue el contrato firmado en Contratos de trabajo.
        </p>
      ) : null}

      {cargando ? (
        <p className="mt-4 text-sm text-zinc-500">Cargando contratados…</p>
      ) : filas.length === 0 ? (
        <div className="mt-4 space-y-2">
          <p className="text-sm text-zinc-500">No hay contratos activos para armar la semana.</p>
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              setFilas([
                {
                  empleadoId: '00000000-0000-4000-8000-000000000021',
                  nombres: 'Ejemplo',
                  apellidos: 'Ayudante',
                  cedula: 'V-00.000.001',
                  cargoCodigo: '2.1',
                  cargoNombre: 'AYUDANTE',
                  clase: 'ayudante',
                  dias: 5,
                  incluirAdelanto: true,
                },
                {
                  empleadoId: '00000000-0000-4000-8000-000000000051',
                  nombres: 'Ejemplo',
                  apellidos: 'Clasificado',
                  cedula: 'V-00.000.002',
                  cargoCodigo: '5.1',
                  cargoNombre: 'ALBAÑIL DE 1ra.',
                  clase: 'clasificado',
                  dias: 5,
                  incluirAdelanto: true,
                },
              ])
            }
          >
            Probar con ayudante y clasificado de ejemplo
          </Button>
        </div>
      ) : (
        <div className="mt-4 overflow-x-auto rounded-xl border border-white/10">
          <Table className="min-w-[980px]">
            <TableHeader>
              <TableRow className="border-white/10 hover:bg-transparent">
                <TableHead className="text-zinc-400">Obrero</TableHead>
                <TableHead className="text-zinc-400">Clase</TableHead>
                <TableHead className="text-zinc-400" title="Días trabajados más faltas justificadas (reposo, permiso). El complemento de alimentación de la Cl. SEXTA no depende de la asistencia.">Días (trab. + justif.)</TableHead>
                <TableHead className="text-right text-zinc-400">Legal</TableHead>
                <TableHead className="text-right text-zinc-400">Patio</TableHead>
                <TableHead className="text-zinc-400">Recibos</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filas.map((f) => {
                const p = previewDe(f.empleadoId);
                return (
                  <TableRow key={f.empleadoId} className="border-white/5 hover:bg-white/[0.03]">
                    <TableCell className="text-white">
                      <div className="font-medium">
                        {f.nombres} {f.apellidos}
                      </div>
                      <div className="font-mono text-xs text-zinc-500">{f.cedula}</div>
                      <div className="mt-0.5 text-[11px] text-zinc-400">
                        {f.sobreUsd
                          ? `Arreglo: USD ${f.sobreUsd} semanal · USD ${f.mensualUsd ?? f.sobreUsd} mensual`
                          : 'Arreglo: monto por defecto'}
                      </div>
                      {!cargoOficialPorCodigo(f.cargoCodigo) ? (
                        <span className="mt-1 inline-block rounded-full border border-red-400/50 bg-red-950/40 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-red-200">
                          ⚠ {AVISO_CARGO_SIN_CODIGO}
                        </span>
                      ) : null}
                      {f.contratoCargado === false ? (
                        <span className="mt-1 inline-block rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-200">
                          Contrato sin cargar
                        </span>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      <select
                        className="rounded-lg border border-white/15 bg-zinc-950 px-2 py-1.5 text-sm text-white"
                        value={f.clase}
                        disabled={!editable}
                        onChange={(e) =>
                          setFilas((prev) =>
                            prev.map((x) =>
                              x.empleadoId === f.empleadoId
                                ? { ...x, clase: e.target.value as ClasePagoObra }
                                : x,
                            ),
                          )
                        }
                      >
                        <option value="ayudante">Ayudante (2.1)</option>
                        <option value="clasificado">Clasificado (de 1ra)</option>
                      </select>
                    </TableCell>
                    <TableCell>
                      <Input
                        type="number"
                        min={0}
                        max={5}
                        step={1}
                        value={f.dias}
                        disabled={!editable}
                        onChange={(e) =>
                          setFilas((prev) =>
                            prev.map((x) =>
                              x.empleadoId === f.empleadoId
                                ? { ...x, dias: Math.max(0, Math.min(5, Number(e.target.value) || 0)) }
                                : x,
                            ),
                          )
                        }
                        className="w-16 border-white/15 bg-zinc-950 text-white"
                      />
                      <label
                        className="mt-1.5 flex items-center gap-1.5 text-[11px] text-zinc-400"
                        title="Cláusula SEXTA c): complemento del beneficio de alimentación, potestativo con carácter general; no depende de la asistencia"
                      >
                        <input
                          type="checkbox"
                          checked={f.otorgarBono !== false}
                          disabled={!editable}
                          onChange={(e) =>
                            setFilas((prev) =>
                              prev.map((x) =>
                                x.empleadoId === f.empleadoId ? { ...x, otorgarBono: e.target.checked } : x,
                              ),
                            )
                          }
                        />
                        Complemento alimentación
                      </label>
                      <div className="mt-1.5 grid grid-cols-2 gap-1 text-[10px] text-zinc-500">
                        <label>
                          H. extra
                          <Input
                            type="number"
                            min={0}
                            step={0.5}
                            value={f.horasExtra ?? 0}
                            disabled={!editable}
                            onChange={(e) =>
                              setFilas((prev) =>
                                prev.map((x) =>
                                  x.empleadoId === f.empleadoId
                                    ? { ...x, horasExtra: Math.max(0, Number(e.target.value) || 0) }
                                    : x,
                                ),
                              )
                            }
                            className="mt-0.5 h-7 w-16 border-white/15 bg-zinc-950 px-1 text-xs text-white"
                          />
                        </label>
                        <label>
                          H. noche
                          <Input
                            type="number"
                            min={0}
                            step={0.5}
                            value={f.horasNocturnas ?? 0}
                            disabled={!editable}
                            onChange={(e) =>
                              setFilas((prev) =>
                                prev.map((x) =>
                                  x.empleadoId === f.empleadoId
                                    ? { ...x, horasNocturnas: Math.max(0, Number(e.target.value) || 0) }
                                    : x,
                                ),
                              )
                            }
                            className="mt-0.5 h-7 w-16 border-white/15 bg-zinc-950 px-1 text-xs text-white"
                          />
                        </label>
                        <label>
                          Fer. trab.
                          <Input
                            type="number"
                            min={0}
                            max={7}
                            step={1}
                            value={f.diasFeriadoTrabajados ?? 0}
                            disabled={!editable}
                            onChange={(e) =>
                              setFilas((prev) =>
                                prev.map((x) =>
                                  x.empleadoId === f.empleadoId
                                    ? { ...x, diasFeriadoTrabajados: Math.max(0, Number(e.target.value) || 0) }
                                    : x,
                                ),
                              )
                            }
                            className="mt-0.5 h-7 w-16 border-white/15 bg-zinc-950 px-1 text-xs text-white"
                          />
                        </label>
                        <label>
                          Desc. trab.
                          <Input
                            type="number"
                            min={0}
                            max={2}
                            step={1}
                            value={f.diasDescansoTrabajado ?? 0}
                            disabled={!editable}
                            onChange={(e) =>
                              setFilas((prev) =>
                                prev.map((x) =>
                                  x.empleadoId === f.empleadoId
                                    ? { ...x, diasDescansoTrabajado: Math.max(0, Number(e.target.value) || 0) }
                                    : x,
                                ),
                              )
                            }
                            className="mt-0.5 h-7 w-16 border-white/15 bg-zinc-950 px-1 text-xs text-white"
                          />
                        </label>
                      </div>
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs text-zinc-300">
                      {p ? (
                        <>
                          {p.semanal.oficio.codigo} · {fmtVes((p.semanal.netoVes ?? p.semanal.totalVes) as number)}
                          {'netoUsd' in p.semanal && p.semanal.deducciones ? (
                            <div className="text-[10px] text-zinc-500">
                              Ded. {fmtUsd(p.semanal.deducciones.totalTrabajadorUsd)}
                            </div>
                          ) : null}
                        </>
                      ) : (
                        '—'
                      )}
                    </TableCell>
                    <TableCell className="text-right font-mono text-sm text-emerald-300">
                      {p ? fmtUsd((p.semanal.netoUsd ?? p.semanal.totalUsd) as number) : '—'}
                    </TableCell>
                    <TableCell>
                      {p ? (
                        <div className="flex flex-wrap gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 gap-1 px-2 text-[11px]"
                            onClick={() => void pdfDe(f, 'legal', p.semanal)}
                          >
                            <FileText className="h-3 w-3" /> Legal
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 gap-1 px-2 text-[11px]"
                            onClick={() => void pdfDe(f, 'patio', p.semanal)}
                          >
                            Patio
                          </Button>
                          <QuintaSemanaEstado p={p} clase={f.clase} />
                        </div>
                      ) : (
                        <span className="text-xs text-zinc-600">Calcular</span>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      <RecibosPeriodoPanel periodoId={guardada?.id ?? null} estadoPeriodo={guardada?.estado} />
    </section>
  );
}
