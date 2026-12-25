'use client';

import { useCallback, useEffect, useState } from 'react';
import { lunesDeSemanaIso } from '@/lib/nomina/semanaIsoNomina';

type Datos = {
  obra: string;
  semana_inicio: string;
  semana_fin: string;
  fechas: string[];
  feriados: Array<{ fecha: string; nombre: string }>;
  planilla_aprobada: boolean;
  trabajadores: Array<{
    nombre: string;
    cedula: string;
    cargo: string;
    fecha_ingreso: string | null;
    categoria: string | null;
    dias: Array<{ fecha: string; estado: string; horas_extra: number }>;
    dias_laborados: number;
    faltas: number;
    horas_extra: number;
    sabados: number;
    domingos: number;
    feriados_trabajados: number;
  }>;
};

const DOW = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
function dow(f: string) {
  const [y, m, d] = f.split('-').map(Number);
  return DOW[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}
function mover(semana: string, dias: number) {
  const [y, m, d] = semana.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + dias)).toISOString().slice(0, 10);
}

export default function SindicatoVista({ token }: { token: string }) {
  const [semana, setSemana] = useState(() => lunesDeSemanaIso(new Date(Date.now() - 240 * 60_000).toISOString().slice(0, 10)));
  const [datos, setDatos] = useState<Datos | null>(null);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    setError(null);
    const res = await fetch(`/api/sindicato/${encodeURIComponent(token)}?semana=${semana}`, { cache: 'no-store' });
    const j = await res.json();
    if (!res.ok) {
      setDatos(null);
      setError(j.error || 'No se pudo cargar');
      return;
    }
    setDatos(j as Datos);
  }, [token, semana]);
  useEffect(() => {
    void cargar();
  }, [cargar]);

  return (
    <main className="min-h-screen bg-zinc-950 text-zinc-100 p-4 md:p-8">
      <div className="mx-auto max-w-7xl space-y-4">
        <div>
          <h1 className="text-2xl font-semibold">Consulta del sindicato · solo lectura</h1>
          <p className="text-sm text-zinc-400">{datos?.obra ?? ''}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <button onClick={() => setSemana(mover(semana, -7))} className="rounded-lg border border-zinc-700 px-3 py-2">
            ← Semana anterior
          </button>
          <span>{datos ? `${datos.semana_inicio} al ${datos.semana_fin}` : semana}</span>
          <button onClick={() => setSemana(mover(semana, 7))} className="rounded-lg border border-zinc-700 px-3 py-2">
            Semana siguiente →
          </button>
          {datos ? (
            <span className={`rounded-full px-3 py-1 text-xs ${datos.planilla_aprobada ? 'bg-emerald-800' : 'bg-amber-800'}`}>
              {datos.planilla_aprobada ? 'Planilla aprobada por RRHH' : 'Planilla preliminar'}
            </span>
          ) : null}
        </div>
        {error ? <p className="text-rose-400">{error}</p> : null}
        {datos ? (
          <div className="overflow-x-auto rounded-xl border border-zinc-800">
            <table className="min-w-full text-sm">
              <thead className="bg-zinc-900 text-zinc-400">
                <tr>
                  <th className="px-3 py-2 text-left">Trabajador</th>
                  <th className="px-2 py-2 text-left">Cédula</th>
                  <th className="px-2 py-2 text-left">Cargo</th>
                  <th className="px-2 py-2 text-left">Ingreso</th>
                  <th className="px-2 py-2 text-left">Categoría</th>
                  {datos.fechas.map((f) => (
                    <th key={f} className="px-2 py-2 text-center">
                      {dow(f)}
                      <span className="block text-xs">{f.slice(5)}</span>
                    </th>
                  ))}
                  <th className="px-2 py-2">Días</th>
                  <th className="px-2 py-2">Faltas</th>
                  <th className="px-2 py-2">H. extra</th>
                  <th className="px-2 py-2">Sáb</th>
                  <th className="px-2 py-2">Dom</th>
                  <th className="px-2 py-2">Fer</th>
                </tr>
              </thead>
              <tbody>
                {datos.trabajadores.map((t, i) => (
                  <tr key={i} className="border-t border-zinc-800">
                    <td className="px-3 py-2">{t.nombre}</td>
                    <td className="px-2 py-2">{t.cedula}</td>
                    <td className="px-2 py-2">{t.cargo}</td>
                    <td className="px-2 py-2">{t.fecha_ingreso ?? '—'}</td>
                    <td className="px-2 py-2">{t.categoria ?? '—'}</td>
                    {t.dias.map((d) => (
                      <td key={d.fecha} className="px-2 py-2 text-center text-xs">
                        {d.estado}
                        {d.horas_extra > 0 ? <span className="block text-amber-300">+{d.horas_extra}h</span> : null}
                      </td>
                    ))}
                    <td className="px-2 py-2 text-center">{t.dias_laborados}</td>
                    <td className="px-2 py-2 text-center">{t.faltas}</td>
                    <td className="px-2 py-2 text-center">{t.horas_extra}</td>
                    <td className="px-2 py-2 text-center">{t.sabados}</td>
                    <td className="px-2 py-2 text-center">{t.domingos}</td>
                    <td className="px-2 py-2 text-center">{t.feriados_trabajados}</td>
                  </tr>
                ))}
                {!datos.trabajadores.length ? (
                  <tr>
                    <td colSpan={18} className="px-3 py-4 text-center text-zinc-500">
                      No hay trabajadores en esta obra.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        ) : null}
        <p className="text-xs text-zinc-500">Este enlace no muestra salarios, datos de contacto, datos personales ni fotos.</p>
      </div>
    </main>
  );
}
