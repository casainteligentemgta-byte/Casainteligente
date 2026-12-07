import type { SupabaseClient } from '@supabase/supabase-js';

/** Supabase en memoria (solo tests): select / update / insert con filtros eq, is, in, gte, lt. */
export type FilaMemoria = Record<string, unknown>;

type Filtro = { col: string; fn: (fila: FilaMemoria) => boolean };

export function crearSupabaseMemoria(
  tablas: Record<string, FilaMemoria[]>,
  opts?: { columnasFaltantes?: string[]; tablasFaltantes?: string[] },
) {
  const columnasFaltantes = opts?.columnasFaltantes ?? [];
  const tablasFaltantes = opts?.tablasFaltantes ?? [];

  function from(tabla: string) {
    const filas = (tablas[tabla] ??= []);
    const filtros: Filtro[] = [];
    let modo: 'select' | 'update' | 'insert' = 'select';
    let payload: FilaMemoria = {};
    let insertadas: FilaMemoria[] = [];
    let columnas = '';

    const ejecutar = () => {
      if (tablasFaltantes.includes(tabla)) {
        return {
          data: null,
          error: { message: `Could not find the table 'public.${tabla}' in the schema cache`, code: 'PGRST205' },
        };
      }
      const usadas = [
        ...Object.keys(payload),
        ...columnas.split(',').map((c) => c.trim()),
        ...filtros.map((f) => f.col),
      ];
      const falta = columnasFaltantes.find((c) => usadas.includes(c));
      if (falta) {
        return {
          data: null,
          error: { message: `Could not find the '${falta}' column of '${tabla}' in the schema cache`, code: 'PGRST204' },
        };
      }
      if (modo === 'insert') {
        filas.push(...insertadas);
        return { data: insertadas, error: null };
      }
      const sel = filas.filter((f) => filtros.every((x) => x.fn(f)));
      if (modo === 'update') for (const f of sel) Object.assign(f, payload);
      return { data: sel.map((f) => ({ ...f })), error: null };
    };

    const builder: Record<string, unknown> = {
      select(cols?: string) {
        columnas = cols ?? '';
        return builder;
      },
      update(p: FilaMemoria) {
        modo = 'update';
        payload = p;
        return builder;
      },
      insert(p: FilaMemoria | FilaMemoria[]) {
        modo = 'insert';
        insertadas = Array.isArray(p) ? p : [p];
        return Promise.resolve(ejecutar());
      },
      eq(col: string, val: unknown) {
        filtros.push({ col, fn: (f) => f[col] === val });
        return builder;
      },
      is(col: string, val: unknown) {
        filtros.push({ col, fn: (f) => (val === null ? f[col] == null : f[col] === val) });
        return builder;
      },
      in(col: string, vals: unknown[]) {
        filtros.push({ col, fn: (f) => vals.includes(f[col]) });
        return builder;
      },
      gte(col: string, val: string) {
        filtros.push({ col, fn: (f) => String(f[col] ?? '') >= val });
        return builder;
      },
      lt(col: string, val: string) {
        filtros.push({ col, fn: (f) => String(f[col] ?? '') < val });
        return builder;
      },
      order() {
        return builder;
      },
      limit() {
        return builder;
      },
      async maybeSingle() {
        const r = ejecutar();
        if (r.error) return { data: null, error: r.error };
        const arr = r.data as FilaMemoria[];
        return { data: arr[0] ?? null, error: null };
      },
      async single() {
        const r = ejecutar();
        if (r.error) return { data: null, error: r.error };
        const arr = r.data as FilaMemoria[];
        return { data: arr[0] ?? null, error: arr[0] ? null : { message: 'not found' } };
      },
      then(resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) {
        return Promise.resolve(ejecutar()).then(resolve, reject);
      },
    };
    return builder;
  }

  return { client: { from } as unknown as SupabaseClient, tablas };
}
