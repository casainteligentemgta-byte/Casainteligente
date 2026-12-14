'use client';

import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { InformesKpi, InformesShell, InformesTabla } from '@/components/informes/InformesShell';
import { descargarCsv } from '@/lib/informes/csv';
import { descargarTextoComoArchivo } from '@/lib/almacen/inventarioExportShare';
import {
  informeCamionesACsv,
  informeCamionesSpreadsheetMl,
  type GrupoInformeCamiones,
  type InformeCamiones,
  type ViajeGranelInforme,
} from '@/lib/camiones-granel/cargarInformeCamiones';
import type { PeriodoCompras } from '@/lib/contabilidad/comprasFiltros';

const PERIODOS: Array<{ id: PeriodoCompras; label: string }> = [
  { id: 'dia', label: 'Día' },
  { id: 'semana', label: 'Semana' },
  { id: 'mes', label: 'Mes' },
  { id: 'rango', label: 'Rango' },
];

function fmtM3(n: number) {
  return `${n.toLocaleString('es-VE', { maximumFractionDigits: 3 })} m³`;
}

const inputStyle: CSSProperties = {
  background: 'rgba(255,255,255,0.06)',
  border: '1px solid rgba(255,255,255,0.12)',
  borderRadius: '10px',
  padding: '8px 12px',
  color: 'var(--label-primary)',
  fontSize: '12px',
  fontWeight: 600,
  fontFamily: 'inherit',
};

function FotoMini({ url, alt }: { url: string | null; alt: string }) {
  if (!url) return <span style={{ color: 'rgba(255,255,255,0.35)' }}>—</span>;
  return (
    <a href={url} target="_blank" rel="noreferrer">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={url}
        alt={alt}
        style={{ width: 48, height: 48, objectFit: 'cover', borderRadius: 8, display: 'block' }}
      />
    </a>
  );
}

export default function InformeCamionesPage() {
  const [periodo, setPeriodo] = useState<PeriodoCompras>('mes');
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [obra, setObra] = useState('');
  const [material, setMaterial] = useState('');
  const [proveedor, setProveedor] = useState('');
  const [placa, setPlaca] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<InformeCamiones | null>(null);

  const qs = useMemo(() => {
    const p = new URLSearchParams();
    p.set('periodo', periodo);
    if (periodo === 'rango') {
      if (desde) p.set('desde', desde);
      if (hasta) p.set('hasta', hasta);
    }
    if (obra) p.set('obra', obra);
    if (material) p.set('material', material);
    if (proveedor) p.set('proveedor', proveedor);
    if (placa) p.set('placa', placa);
    return p.toString();
  }, [periodo, desde, hasta, obra, material, proveedor, placa]);

  const cargar = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/informes/camiones?${qs}`, { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'No se pudo cargar');
      setData(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error');
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [qs]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const viajes: ViajeGranelInforme[] = data?.viajes ?? [];
  const grupos = (titulo: string, filas: GrupoInformeCamiones[]) => (
    <div style={{ marginBottom: 16 }}>
      <h2 style={{ margin: '0 0 8px', fontSize: 14, fontWeight: 700, color: 'var(--label-primary)' }}>
        {titulo}
      </h2>
      <InformesTabla
        headers={['Grupo', 'Viajes', 'm³']}
        empty="Sin datos."
        rows={filas.map((g) => [g.etiqueta, String(g.viajes), fmtM3(g.m3)])}
      />
    </div>
  );

  return (
    <InformesShell
      titulo="Camiones a granel"
      subtitulo={
        data?.rango
          ? `${data.rango.desde} → ${data.rango.hasta} · viajes de arena, piedra y agregados`
          : 'Viajes registrados con /camion (Telegram). Stock ya ingresado; la factura se vincula después.'
      }
      actions={
        <>
          {PERIODOS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPeriodo(p.id)}
              style={{
                border: periodo === p.id ? '1px solid #34C759' : '1px solid rgba(255,255,255,0.12)',
                background: periodo === p.id ? 'rgba(52,199,89,0.15)' : 'rgba(255,255,255,0.06)',
                color: periodo === p.id ? '#34C759' : 'var(--label-secondary)',
                borderRadius: '10px',
                padding: '8px 12px',
                fontWeight: 700,
                fontSize: '12px',
                cursor: 'pointer',
                fontFamily: 'inherit',
              }}
            >
              {p.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => data && descargarCsv('camiones-granel.csv', informeCamionesACsv(data))}
            disabled={!viajes.length}
            style={{
              border: 'none',
              background: '#007AFF',
              color: 'white',
              borderRadius: '10px',
              padding: '8px 12px',
              fontWeight: 700,
              fontSize: '12px',
              cursor: viajes.length ? 'pointer' : 'not-allowed',
              opacity: viajes.length ? 1 : 0.5,
              fontFamily: 'inherit',
            }}
          >
            CSV
          </button>
          <button
            type="button"
            onClick={() => {
              if (!data) return;
              descargarTextoComoArchivo(
                `\uFEFF${informeCamionesSpreadsheetMl(data)}`,
                'camiones-granel.xls',
                'application/vnd.ms-excel;charset=utf-8',
              );
            }}
            disabled={!viajes.length}
            style={{
              border: 'none',
              background: '#15803D',
              color: 'white',
              borderRadius: '10px',
              padding: '8px 12px',
              fontWeight: 700,
              fontSize: '12px',
              cursor: viajes.length ? 'pointer' : 'not-allowed',
              opacity: viajes.length ? 1 : 0.5,
              fontFamily: 'inherit',
            }}
          >
            Excel
          </button>
        </>
      }
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
        {periodo === 'rango' ? (
          <>
            <input
              type="date"
              value={desde}
              onChange={(e) => setDesde(e.target.value)}
              aria-label="Desde"
              style={inputStyle}
            />
            <input
              type="date"
              value={hasta}
              onChange={(e) => setHasta(e.target.value)}
              aria-label="Hasta"
              style={inputStyle}
            />
          </>
        ) : null}
        <select aria-label="Obra" value={obra} onChange={(e) => setObra(e.target.value)} style={inputStyle}>
          <option value="">Todas las obras</option>
          {(data?.facetObras ?? []).map((o) => (
            <option key={o.id} value={o.id}>
              {o.nombre}
            </option>
          ))}
        </select>
        <select
          aria-label="Material"
          value={material}
          onChange={(e) => setMaterial(e.target.value)}
          style={inputStyle}
        >
          <option value="">Todos los materiales</option>
          {(data?.facetMateriales ?? []).map((o) => (
            <option key={o.id} value={o.id}>
              {o.nombre}
            </option>
          ))}
        </select>
        <select
          aria-label="Proveedor"
          value={proveedor}
          onChange={(e) => setProveedor(e.target.value)}
          style={inputStyle}
        >
          <option value="">Todos los proveedores</option>
          {(data?.facetProveedores ?? []).map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
        <select aria-label="Placa" value={placa} onChange={(e) => setPlaca(e.target.value)} style={inputStyle}>
          <option value="">Todas las placas</option>
          {(data?.facetPlacas ?? []).map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', marginBottom: '14px' }}>
        <InformesKpi label="Viajes" value={String(data?.resumen.viajes ?? 0)} />
        <InformesKpi label="m³ totales" value={fmtM3(data?.resumen.m3 ?? 0)} color="#5AC8FA" />
      </div>

      {error ? <p style={{ color: '#FF3B30', fontSize: '13px' }}>{error}</p> : null}
      {loading ? (
        <p style={{ color: 'var(--label-secondary)', fontSize: '13px' }}>Cargando…</p>
      ) : (
        <>
          {grupos('Por material', data?.porMaterial ?? [])}
          {grupos('Por obra', data?.porObra ?? [])}
          {grupos('Por proveedor', data?.porProveedor ?? [])}
          {grupos('Por placa', data?.porPlaca ?? [])}

          <h2 style={{ margin: '8px 0', fontSize: 14, fontWeight: 700, color: 'var(--label-primary)' }}>
            Viajes
          </h2>
          <InformesTabla
            headers={['Fecha', 'Obra', 'Placa', 'Material', 'm³', 'Proveedor', 'Foto placa', 'Foto camión', 'Foto material']}
            empty="Sin viajes en este período."
            rows={viajes.map((v) => [
              v.fecha,
              <>
                {v.obra}
                <span style={{ display: 'block', fontSize: 11, color: 'rgba(255,255,255,0.35)' }}>
                  {v.ubicacion}
                </span>
              </>,
              v.placa,
              v.material,
              fmtM3(v.m3),
              v.proveedor || '—',
              <FotoMini key={`${v.id}-p`} url={v.fotoPlacaUrl} alt={`Placa ${v.placa}`} />,
              <FotoMini key={`${v.id}-c`} url={v.fotoCamionUrl} alt={`Camión ${v.placa}`} />,
              <FotoMini key={`${v.id}-m`} url={v.fotoMaterialUrl} alt={v.material} />,
            ])}
          />
        </>
      )}
    </InformesShell>
  );
}
