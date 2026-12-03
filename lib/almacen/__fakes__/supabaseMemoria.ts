/**
 * Supabase en memoria para pruebas unitarias (solo lo que usan estas pruebas):
 * select / insert / update con eq, neq, is, not(is null), in, ilike, order, limit,
 * maybeSingle, single. Respeta `unique` declarados por tabla.
 */
type Fila = Record<string, unknown>;
type Filtro = (f: Fila) => boolean;

export type SupabaseMemoria = {
  client: { from: (tabla: string) => unknown };
  tablas: Record<string, Fila[]>;
};

let seq = 0;
function nuevoId(): string {
  seq += 1;
  const hex = seq.toString(16).padStart(12, '0');
  return `00000000-0000-4000-8000-${hex}`;
}

export function crearSupabaseMemoria(
  inicial: Record<string, Fila[]> = {},
  opts: { unicos?: Record<string, string[]> } = {},
): SupabaseMemoria {
  const tablas: Record<string, Fila[]> = {};
  for (const [k, v] of Object.entries(inicial)) tablas[k] = v.map((r) => ({ ...r }));
  const unicos = opts.unicos ?? {};

  const from = (tabla: string) => {
    tablas[tabla] ??= [];
    const st: {
      op: 'select' | 'insert' | 'update';
      payload: Fila | Fila[] | null;
      filtros: Filtro[];
      limite: number | null;
      modo: 'many' | 'single' | 'maybe';
    } = { op: 'select', payload: null, filtros: [], limite: null, modo: 'many' };

    const ejecutar = (): { data: unknown; error: { message: string; code?: string } | null } => {
      const rows = tablas[tabla];
      if (st.op === 'insert') {
        const lista = Array.isArray(st.payload) ? st.payload : [st.payload ?? {}];
        const insertadas: Fila[] = [];
        for (const p of lista) {
          for (const col of unicos[tabla] ?? []) {
            const v = p[col];
            if (v != null && rows.some((r) => r[col] === v)) {
              return {
                data: null,
                error: {
                  message: `duplicate key value violates unique constraint "${tabla}_${col}_key"`,
                  code: '23505',
                },
              };
            }
          }
          const fila = { id: nuevoId(), ...p };
          rows.push(fila);
          insertadas.push(fila);
        }
        return { data: st.modo === 'many' ? insertadas : insertadas[0] ?? null, error: null };
      }
      let sel = rows.filter((r) => st.filtros.every((f) => f(r)));
      if (st.op === 'update') {
        for (const r of sel) Object.assign(r, st.payload);
        return { data: sel, error: null };
      }
      if (st.limite != null) sel = sel.slice(0, st.limite);
      if (st.modo === 'single') {
        return sel.length === 1
          ? { data: sel[0], error: null }
          : { data: null, error: { message: 'JSON object requested, multiple (or no) rows returned' } };
      }
      if (st.modo === 'maybe') return { data: sel[0] ?? null, error: null };
      return { data: sel, error: null };
    };

    const b: Record<string, unknown> = {
      select() {
        return b;
      },
      insert(p: Fila | Fila[]) {
        st.op = 'insert';
        st.payload = p;
        return b;
      },
      update(p: Fila) {
        st.op = 'update';
        st.payload = p;
        return b;
      },
      eq(c: string, v: unknown) {
        st.filtros.push((r) => r[c] === v);
        return b;
      },
      neq(c: string, v: unknown) {
        st.filtros.push((r) => r[c] !== v);
        return b;
      },
      is(c: string, v: unknown) {
        st.filtros.push((r) => (r[c] ?? null) === v);
        return b;
      },
      not(c: string, op: string, v: unknown) {
        if (op === 'is' && v === null) st.filtros.push((r) => r[c] != null);
        return b;
      },
      in(c: string, vs: unknown[]) {
        st.filtros.push((r) => vs.includes(r[c]));
        return b;
      },
      ilike(c: string, patron: string) {
        const needle = patron.replace(/%/g, '').toLowerCase();
        st.filtros.push((r) => String(r[c] ?? '').toLowerCase().includes(needle));
        return b;
      },
      or() {
        return b;
      },
      order() {
        return b;
      },
      limit(n: number) {
        st.limite = n;
        return b;
      },
      single() {
        st.modo = 'single';
        return Promise.resolve(ejecutar());
      },
      maybeSingle() {
        st.modo = 'maybe';
        return Promise.resolve(ejecutar());
      },
      then(res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) {
        return Promise.resolve(ejecutar()).then(res, rej);
      },
    };
    return b;
  };

  return { client: { from }, tablas };
}
