'use client';

import { useCallback, useMemo, useState } from 'react';
import {
  BookOpen,
  Calculator,
  Camera,
  ClipboardList,
  FileSpreadsheet,
  LayoutDashboard,
  Ruler,
  Search,
  X,
} from 'lucide-react';
import { useOfflineMediciones } from '@/hooks/useOfflineMediciones';
import {
  avanceBrutoDia,
  avanceNetoDia,
  fechaCivilCaracas,
  formatCantidad,
  formatPorcentaje,
  formatUsd,
  porcentajeContrato,
  porcentajeFisicoObra,
  saldoDisponible,
} from '@/lib/control-obra/calcularAvance';
import { MOCK_MEDICIONES_HOY, MOCK_OBRA, MOCK_PARTIDAS } from '@/lib/control-obra/mockObra';
import type { MedicionPendiente } from '@/lib/control-obra/colaMedicionesOffline';

export type RolControlObra = 'tecnico' | 'direccion';
export type TabControlObra = 'mediciones' | 'fotos' | 'parte' | 'estimar' | 'direccion';

type MedicionSesion = {
  client_uuid: string;
  partida_id: string;
  cantidad_medida: number;
  precio_unitario: number;
  origen: 'seed' | 'sesion';
};

const SEED_SESION: MedicionSesion[] = MOCK_MEDICIONES_HOY.map((m, i) => ({
  client_uuid: `seed-${i}`,
  partida_id: m.partida_id,
  cantidad_medida: m.cantidad_medida,
  precio_unitario: m.precio_unitario,
  origen: 'seed' as const,
}));

type Props = {
  rolInicial?: RolControlObra;
};

export default function ControlObraMobile({ rolInicial = 'direccion' }: Props) {
  const obra = MOCK_OBRA;
  const offline = useOfflineMediciones({ obraId: obra.id, mock: true });
  const [rol, setRol] = useState<RolControlObra>(rolInicial);
  const [tab, setTab] = useState<TabControlObra>('mediciones');
  const [busqueda, setBusqueda] = useState('');
  const [partidaId, setPartidaId] = useState(MOCK_PARTIDAS[0].id);
  const [cantidad, setCantidad] = useState('');
  const [observacion, setObservacion] = useState('');
  const [guiaAbierta, setGuiaAbierta] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [medicionesSesion, setMedicionesSesion] = useState<MedicionSesion[]>(SEED_SESION);

  const activas = useMemo(() => MOCK_PARTIDAS.filter((p) => p.activa), []);
  const filtradas = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    if (!q) return activas;
    return activas.filter(
      (p) =>
        p.codigo.toLowerCase().includes(q) ||
        p.descripcion.toLowerCase().includes(q) ||
        p.disciplina.toLowerCase().includes(q),
    );
  }, [activas, busqueda]);

  const partida = useMemo(
    () => MOCK_PARTIDAS.find((p) => p.id === partidaId) ?? MOCK_PARTIDAS[0],
    [partidaId],
  );

  const extraPorPartida = useCallback(
    (id: string) =>
      medicionesSesion
        .filter((m) => m.partida_id === id)
        .reduce((acc, m) => acc + m.cantidad_medida, 0),
    [medicionesSesion],
  );

  const partidasConSesion = useMemo(
    () =>
      MOCK_PARTIDAS.map((p) => ({
        ...p,
        cantidad_acumulada: p.cantidad_acumulada + extraPorPartida(p.id),
      })),
    [extraPorPartida],
  );

  const partidaViva = useMemo(
    () => partidasConSesion.find((p) => p.id === partida.id) ?? partidasConSesion[0],
    [partidasConSesion, partida.id],
  );

  const medidoHoy = extraPorPartida(partida.id);
  const saldo = saldoDisponible(partidaViva.cantidad_contratada, partidaViva.cantidad_acumulada);
  const pctContrato = porcentajeContrato(partidaViva.cantidad_contratada, partidaViva.cantidad_acumulada);

  const lineasHoy = useMemo(
    () =>
      medicionesSesion.map((m) => ({
        cantidad_medida: m.cantidad_medida,
        precio_unitario: m.precio_unitario,
      })),
    [medicionesSesion],
  );
  const brutoHoy = avanceBrutoDia(lineasHoy);
  const netoHoy = avanceNetoDia(brutoHoy, obra.porcentaje_retencion, obra.porcentaje_anticipo);
  const pctFisico = porcentajeFisicoObra(partidasConSesion);

  const registrar = useCallback(() => {
    const n = Number(String(cantidad).replace(',', '.'));
    if (!Number.isFinite(n) || n === 0) {
      setAviso('Indique una cantidad distinta de cero.');
      return;
    }
    const item = offline.enqueue({
      obra_id: obra.id,
      partida_id: partida.id,
      fecha: fechaCivilCaracas(),
      cantidad_medida: n,
      observacion,
    });
    setMedicionesSesion((prev) => [
      ...prev,
      {
        client_uuid: item.client_uuid,
        partida_id: partida.id,
        cantidad_medida: n,
        precio_unitario: partida.precio_unitario,
        origen: 'sesion',
      },
    ]);
    setCantidad('');
    setObservacion('');
    setAviso(
      n > saldo
        ? `Registrado. La cantidad supera el saldo (${formatCantidad(saldo, partida.unidad)}).`
        : `Medición de ${formatCantidad(n, partida.unidad)} en ${partida.codigo}.`,
    );
  }, [cantidad, observacion, offline, obra.id, partida, saldo]);

  const exportarExcel = useCallback(async () => {
    const XLSX = await import('xlsx');
    const filas = partidasConSesion.map((p) => ({
      Código: p.codigo,
      Descripción: p.descripcion,
      Unidad: p.unidad,
      Disciplina: p.disciplina,
      Contratado: p.cantidad_contratada,
      Acumulado: p.cantidad_acumulada,
      'Saldo disp.': saldoDisponible(p.cantidad_contratada, p.cantidad_acumulada),
      '% contrato': porcentajeContrato(p.cantidad_contratada, p.cantidad_acumulada),
      'P.U. USD': p.precio_unitario,
      Activa: p.activa ? 'sí' : 'no',
    }));
    const ws = XLSX.utils.json_to_sheet(filas);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Partidas');
    XLSX.writeFile(wb, `control-obra-${obra.nombre.replace(/\s+/g, '-').toLowerCase()}.xlsx`);
  }, [obra.nombre, partidasConSesion]);

  const tabs: { id: TabControlObra; label: string; icon: typeof Ruler; soloDireccion?: boolean }[] = [
    { id: 'mediciones', label: 'Mediciones', icon: Ruler },
    { id: 'fotos', label: 'Fotos', icon: Camera },
    { id: 'parte', label: 'Parte Diario', icon: ClipboardList },
    { id: 'estimar', label: 'Estimar', icon: Calculator, soloDireccion: true },
    { id: 'direccion', label: 'Dirección', icon: LayoutDashboard, soloDireccion: true },
  ];
  const tabsVisibles = tabs.filter((t) => !(t.soloDireccion && rol === 'tecnico'));

  return (
    <div className="relative flex h-[100dvh] max-h-[100dvh] w-full min-w-0 flex-col overflow-hidden bg-[var(--bg-primary)] text-[var(--label-primary)]">
      <header className="shrink-0 border-b border-[var(--separator)] px-3 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
        <div className="flex min-w-0 items-center gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo-casa-inteligente.png"
            alt="Casa Inteligente"
            width={28}
            height={28}
            className="h-7 w-7 shrink-0 rounded-md object-cover"
          />
          <h1 className="min-w-0 flex-1 truncate text-[13px] font-semibold leading-tight">
            {obra.nombre}
          </h1>
          <StatusBadge online={offline.online} pendingCount={offline.pendingCount} />
        </div>
        <div className="mt-2 flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={() => setGuiaAbierta(true)}
            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-[var(--bg-tertiary)] px-3 text-[12px] font-medium text-[var(--ios-blue)]"
          >
            <BookOpen className="h-3.5 w-3.5" aria-hidden />
            Guía
          </button>
          <div
            className="grid min-w-0 flex-1 grid-cols-2 rounded-full bg-[var(--bg-tertiary)] p-0.5"
            role="tablist"
            aria-label="Rol"
          >
            {(['tecnico', 'direccion'] as const).map((r) => (
              <button
                key={r}
                type="button"
                role="tab"
                data-testid={`rol-${r}`}
                aria-selected={rol === r}
                onClick={() => {
                  setRol(r);
                  if (r === 'tecnico' && (tab === 'estimar' || tab === 'direccion')) {
                    setTab('mediciones');
                  }
                }}
                className={`truncate rounded-full px-2 py-1 text-[12px] font-medium ${
                  rol === r
                    ? 'bg-[var(--ios-blue)] text-white'
                    : 'text-[var(--label-secondary)]'
                }`}
              >
                {r === 'tecnico' ? 'Técnico' : 'Dirección'}
              </button>
            ))}
          </div>
        </div>
      </header>

      <main className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto px-3 py-3">
        {rol === 'direccion' ? (
          <section className="mb-3 rounded-2xl border border-[var(--glass-border)] bg-[var(--bg-secondary)] p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] font-medium uppercase tracking-wide text-[var(--label-tertiary)]">
                  Avance real hoy
                </p>
                <p className="truncate text-sm font-semibold">Resumen ejecutivo</p>
              </div>
              <button
                type="button"
                onClick={() => setTab('direccion')}
                className="shrink-0 text-[12px] font-medium text-[var(--ios-blue)]"
              >
                Ver Tablero →
              </button>
            </div>
            <div className="mt-2 grid grid-cols-3 gap-2">
              <Kpi label="Bruto" value={formatUsd(brutoHoy)} />
              <Kpi label="Neto" value={formatUsd(netoHoy)} />
              <Kpi label="% físico" value={formatPorcentaje(pctFisico)} />
            </div>
            <p className="mt-2 text-[10px] leading-snug text-[var(--label-tertiary)]">
              Neto = bruto − retención {obra.porcentaje_retencion}% − anticipo {obra.porcentaje_anticipo}%.
            </p>
          </section>
        ) : null}

        {tab === 'mediciones' ? (
          <>
            <section className="min-w-0 overflow-x-hidden">
              <div className="flex min-w-0 items-center gap-2">
                <h2 className="min-w-0 flex-1 truncate text-[13px] font-semibold">
                  1. Seleccionar Partida
                </h2>
                <span className="shrink-0 rounded-full bg-[var(--bg-tertiary)] px-2 py-0.5 text-[10px] font-medium text-[var(--label-secondary)]">
                  {activas.length} activas
                </span>
                <button
                  type="button"
                  onClick={() => void exportarExcel()}
                  className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-[var(--ios-green)]/15 px-2 text-[11px] font-medium text-[var(--ios-green)]"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden />
                  Excel (.xlsx)
                </button>
              </div>
              <label className="relative mt-2 block">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--label-tertiary)]" />
                <input
                  type="search"
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                  placeholder="Código o texto"
                  className="h-9 w-full min-w-0 rounded-xl border border-[var(--separator)] bg-[var(--bg-secondary)] pl-8 pr-3 text-[13px] outline-none placeholder:text-[var(--label-tertiary)]"
                />
              </label>
              <div className="-mx-3 mt-2 overflow-x-auto overflow-y-hidden px-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                <div className="flex w-max gap-1.5">
                  {filtradas.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setPartidaId(p.id)}
                      className={`shrink-0 rounded-full px-3 py-1 text-[12px] font-medium ${
                        p.id === partida.id
                          ? 'bg-[var(--ios-blue)] text-white'
                          : 'bg-[var(--bg-tertiary)] text-[var(--label-secondary)]'
                      }`}
                    >
                      {p.codigo}
                    </button>
                  ))}
                  {filtradas.length === 0 ? (
                    <span className="text-[12px] text-[var(--label-tertiary)]">Sin partidas</span>
                  ) : null}
                </div>
              </div>
            </section>

            <section className="mt-3 rounded-2xl border border-[var(--glass-border)] bg-[var(--bg-secondary)] p-3">
              <div className="flex min-w-0 items-start gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-center gap-2">
                    <p className="truncate font-mono text-sm font-semibold">{partidaViva.codigo}</p>
                    <span className="shrink-0 text-[11px] text-[var(--label-tertiary)]">
                      {partidaViva.unidad}
                    </span>
                    <span className="shrink-0 rounded-full bg-[var(--ios-blue)]/15 px-2 py-0.5 text-[10px] font-medium text-[var(--ios-blue)]">
                      {formatPorcentaje(pctContrato)} contrato
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-[12px] leading-snug text-[var(--label-secondary)]">
                    {partidaViva.descripcion}
                  </p>
                </div>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2">
                <Kpi label="Contratado" value={formatCantidad(partidaViva.cantidad_contratada, partidaViva.unidad)} />
                <Kpi label="Saldo disp." value={formatCantidad(saldo, partidaViva.unidad)} />
                <Kpi label="Medido hoy" value={formatCantidad(medidoHoy, partidaViva.unidad)} />
              </div>
            </section>

            <section className="mt-3 rounded-2xl border border-[var(--glass-border)] bg-[var(--bg-secondary)] p-3">
              <h3 className="text-[13px] font-semibold">Registrar medición</h3>
              <div className="mt-2 flex min-w-0 items-end gap-2">
                <label className="min-w-0 flex-1">
                  <span className="text-[10px] uppercase tracking-wide text-[var(--label-tertiary)]">
                    Cantidad ({partida.unidad})
                  </span>
                  <input
                    data-testid="cantidad-medida"
                    inputMode="decimal"
                    value={cantidad}
                    onChange={(e) => setCantidad(e.target.value)}
                    placeholder="ej. 1"
                    className="mt-1 h-10 w-full min-w-0 rounded-xl border border-[var(--separator)] bg-[var(--bg-tertiary)] px-3 text-[15px] outline-none placeholder:text-[var(--label-tertiary)]"
                  />
                </label>
                <button
                  type="button"
                  data-testid="registrar-medicion"
                  onClick={registrar}
                  className="h-10 shrink-0 rounded-xl bg-[var(--ios-blue)] px-4 text-[13px] font-semibold text-white"
                >
                  Registrar
                </button>
              </div>
              <input
                value={observacion}
                onChange={(e) => setObservacion(e.target.value)}
                placeholder="Observación (opcional)"
                className="mt-2 h-9 w-full min-w-0 rounded-xl border border-[var(--separator)] bg-[var(--bg-tertiary)] px-3 text-[13px] outline-none placeholder:text-[var(--label-tertiary)]"
              />
              {aviso ? (
                <p className="mt-2 text-[11px] leading-snug text-[var(--ios-teal)]">{aviso}</p>
              ) : (
                <p className="mt-2 text-[11px] text-[var(--label-tertiary)]">
                  Se guarda en el dispositivo y se sincroniza al volver la señal.
                </p>
              )}
              <ColaOffline queue={offline.queue} onRetry={offline.retry} onRemove={offline.remove} />
            </section>
          </>
        ) : null}

        {tab === 'fotos' ? (
          <Placeholder
            titulo="Fotos de medición"
            texto="Adjunte evidencia por medición. El bucket fotos-medicion queda listo en la migración 423."
          />
        ) : null}
        {tab === 'parte' ? (
          <Placeholder
            titulo="Parte diario"
            texto="Resumen técnico, incidencias y cierre (borrador → enviado → aprobado)."
          />
        ) : null}
        {tab === 'estimar' ? (
          <Placeholder
            titulo="Estimar"
            texto="Valuación neta del día con retención y anticipo. Paso siguiente del módulo."
          />
        ) : null}
        {tab === 'direccion' ? (
          <Placeholder
            titulo="Tablero de dirección"
            texto={`Bruto ${formatUsd(brutoHoy)} · Neto ${formatUsd(netoHoy)} · ${formatPorcentaje(pctFisico)} físico.`}
          />
        ) : null}
      </main>

      <nav
        className="grid shrink-0 border-t border-[var(--separator)] bg-[var(--barra-fondo)] pb-[max(0.4rem,env(safe-area-inset-bottom))] pt-1"
        style={{ gridTemplateColumns: `repeat(${tabsVisibles.length}, minmax(0, 1fr))` }}
        aria-label="Navegación de control de obra"
      >
        {tabsVisibles.map((t) => {
          const Icon = t.icon;
          const activo = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                if (t.id === 'direccion') setRol('direccion');
                setTab(t.id);
              }}
              className="flex min-w-0 flex-col items-center gap-0.5 px-0.5 py-1"
            >
              <Icon
                className={`h-5 w-5 ${activo ? 'text-[var(--ios-blue)]' : 'text-[var(--label-tertiary)]'}`}
                aria-hidden
              />
              <span
                className={`w-full truncate text-center text-[9px] font-medium leading-tight ${
                  activo ? 'text-[var(--ios-blue)]' : 'text-[var(--label-tertiary)]'
                }`}
              >
                {t.label}
              </span>
            </button>
          );
        })}
      </nav>

      {guiaAbierta ? (
        <div className="absolute inset-0 z-20 flex items-end bg-black/50" role="dialog" aria-label="Guía">
          <div className="w-full min-w-0 rounded-t-2xl bg-[var(--bg-secondary)] p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">Cómo medir en campo</h2>
              <button type="button" onClick={() => setGuiaAbierta(false)} aria-label="Cerrar">
                <X className="h-5 w-5" />
              </button>
            </div>
            <ol className="mt-3 list-decimal space-y-2 pl-4 text-[12px] leading-snug text-[var(--label-secondary)]">
              <li>Elija la partida (CAM, cerco, acceso, domótica).</li>
              <li>Registre la cantidad. Queda en el teléfono si no hay señal.</li>
              <li>Dirección ve bruto, neto (retención + anticipo) y % físico.</li>
            </ol>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function StatusBadge({ online, pendingCount }: { online: boolean; pendingCount: number }) {
  const conexion = online ? 'Online' : 'Offline';
  return (
    <div className="flex shrink-0 items-center gap-1">
      <span
        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
          online ? 'bg-[var(--ios-green)]/20 text-[var(--ios-green)]' : 'bg-white/10 text-[var(--label-secondary)]'
        }`}
      >
        {conexion}
      </span>
      {pendingCount > 0 ? (
        <span className="rounded-full bg-[var(--ios-orange)]/20 px-2 py-0.5 text-[10px] font-semibold text-[var(--ios-orange)]">
          {pendingCount} pend.
        </span>
      ) : null}
    </div>
  );
}

function Kpi({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-xl bg-[var(--bg-tertiary)] px-2 py-1.5">
      <p className="truncate text-[10px] text-[var(--label-tertiary)]">{label}</p>
      <p className="truncate text-[12px] font-semibold tabular-nums">{value}</p>
    </div>
  );
}

function Placeholder({ titulo, texto }: { titulo: string; texto: string }) {
  return (
    <section className="rounded-2xl border border-[var(--glass-border)] bg-[var(--bg-secondary)] p-4">
      <h2 className="text-sm font-semibold">{titulo}</h2>
      <p className="mt-1 text-[12px] leading-snug text-[var(--label-secondary)]">{texto}</p>
    </section>
  );
}

function ColaOffline({
  queue,
  onRetry,
  onRemove,
}: {
  queue: MedicionPendiente[];
  onRetry: (clientUuid?: string) => Promise<void>;
  onRemove: (clientUuid: string) => void;
}) {
  if (queue.length === 0) return null;
  return (
    <ul className="mt-3 space-y-1.5">
      {queue.map((item) => (
        <li
          key={item.client_uuid}
          className="flex min-w-0 items-center gap-2 rounded-lg bg-[var(--bg-tertiary)] px-2 py-1.5 text-[11px]"
        >
          <span className="min-w-0 flex-1 truncate">
            {item.cantidad_medida} · {item.status === 'error' ? item.error : item.status}
          </span>
          <button
            type="button"
            className="shrink-0 text-[var(--ios-blue)]"
            onClick={() => void onRetry(item.client_uuid)}
          >
            Reintentar
          </button>
          <button type="button" className="shrink-0 text-[var(--ios-red)]" onClick={() => onRemove(item.client_uuid)}>
            Quitar
          </button>
        </li>
      ))}
    </ul>
  );
}
