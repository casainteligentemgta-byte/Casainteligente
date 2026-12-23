'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';

export type CargoOpcion = { codigo: string; nombre: string; nivel: number; salario_diario_ves: number | null };

function norm(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(',', '.').trim();
}

/** Selector de cargo del tabulador, buscable por nombre o código (móvil). */
export default function SelectorCargoBuscable({
  cargos,
  value,
  onChange,
  placeholder = 'Buscar cargo por nombre o código (p. ej. albañil o 5.1)',
}: {
  cargos: CargoOpcion[];
  value: string;
  onChange: (codigo: string) => void;
  placeholder?: string;
}) {
  const sel = cargos.find((c) => c.codigo === value) ?? null;
  const [q, setQ] = useState('');
  const [abierto, setAbierto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDoc = (e: MouseEvent | TouchEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setAbierto(false);
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('touchstart', onDoc);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('touchstart', onDoc);
    };
  }, []);

  const filtrados = useMemo(() => {
    const t = norm(q);
    if (!t) return cargos;
    const partes = t.split(/\s+/).filter(Boolean);
    return cargos.filter((c) => {
      const blob = norm(`${c.codigo} ${c.nombre} nivel ${c.nivel}`);
      return partes.every((p) => blob.includes(p)) || c.codigo === t;
    });
  }, [cargos, q]);

  return (
    <div ref={ref} className="relative">
      {sel && !abierto ? (
        <button
          type="button"
          onClick={() => {
            setAbierto(true);
            setQ('');
          }}
          className="flex min-h-[3rem] w-full items-center justify-between gap-2 rounded-xl border border-emerald-400/40 bg-black/40 px-3 py-2 text-left text-sm text-zinc-100"
        >
          <span>
            <span className="font-bold text-emerald-300">{sel.codigo}</span> {sel.nombre}
            <span className="ml-1 text-[11px] text-zinc-400">· Nivel {sel.nivel}</span>
          </span>
          <span
            role="button"
            aria-label="Quitar cargo"
            onClick={(e) => {
              e.stopPropagation();
              onChange('');
              setQ('');
              setAbierto(true);
            }}
            className="rounded-full p-1 text-zinc-400 hover:text-white"
          >
            <X className="h-4 w-4" />
          </span>
        </button>
      ) : (
        <label className="relative block">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
          <input
            value={q}
            onFocus={() => setAbierto(true)}
            onChange={(e) => {
              setQ(e.target.value);
              setAbierto(true);
            }}
            placeholder={placeholder}
            autoComplete="off"
            className="h-12 w-full rounded-xl border border-white/10 bg-black/40 pl-10 pr-3 text-sm text-zinc-100 placeholder:text-zinc-600"
          />
        </label>
      )}
      {abierto ? (
        <ul className="absolute z-30 mt-1 max-h-72 w-full overflow-auto rounded-xl border border-white/10 bg-zinc-950 shadow-xl">
          {filtrados.length === 0 ? <li className="px-3 py-3 text-xs text-zinc-500">Sin coincidencias.</li> : null}
          {filtrados.map((c) => (
            <li key={c.codigo}>
              <button
                type="button"
                onClick={() => {
                  onChange(c.codigo);
                  setAbierto(false);
                  setQ('');
                }}
                className={`flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-sm hover:bg-white/5 ${
                  c.codigo === value ? 'bg-emerald-950/40' : ''
                }`}
              >
                <span>
                  <span className="font-bold text-emerald-300">{c.codigo}</span> {c.nombre}
                </span>
                <span className="shrink-0 text-[11px] text-zinc-400">Nivel {c.nivel}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
