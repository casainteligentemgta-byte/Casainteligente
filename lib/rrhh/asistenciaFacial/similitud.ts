/**
 * Similitud entre embeddings faciales: réplica exacta de `similarity` de
 * @vladmandic/human 3.3.6 (order 2, multiplier 25, min 0.2, max 0.8), para que el
 * servidor y el kiosco obtengan el mismo número. Resultado 0..1.
 */
export function similitudEmbedding(a: readonly number[], b: readonly number[]): number {
  if (!a.length || a.length !== b.length) return 0;
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) {
    const d = (Number(a[i]) || 0) - (Number(b[i]) || 0);
    sum += d * d;
  }
  const dist = Math.round(100 * 25 * sum) / 100;
  if (dist === 0) return 1;
  const root = Math.sqrt(dist);
  const norm = (1 - root / 100 - 0.2) / (0.8 - 0.2);
  return Math.round(100 * Math.max(Math.min(norm, 1), 0)) / 100;
}

export type CandidatoRostro = { empleado_id: string; embedding: readonly number[] };

export type ResultadoBusqueda = {
  empleado_id: string | null;
  similitud: number;
  segundo: number;
  aceptado: boolean;
  motivo?: 'sin_candidatos' | 'bajo_umbral' | 'ambiguo';
};

export function buscarRostro(
  descriptor: readonly number[],
  candidatos: readonly CandidatoRostro[],
  opts: { umbral: number; margen: number },
): ResultadoBusqueda {
  if (!candidatos.length) return { empleado_id: null, similitud: 0, segundo: 0, aceptado: false, motivo: 'sin_candidatos' };
  let mejor: CandidatoRostro | null = null;
  let mejorS = -1;
  let segundoS = 0;
  for (const c of candidatos) {
    const s = similitudEmbedding(descriptor, c.embedding);
    if (s > mejorS) {
      if (mejor && mejor.empleado_id !== c.empleado_id) segundoS = Math.max(segundoS, mejorS);
      mejorS = s;
      mejor = c;
    } else if (!mejor || c.empleado_id !== mejor.empleado_id) {
      segundoS = Math.max(segundoS, s);
    }
  }
  const similitud = Math.max(0, mejorS);
  if (similitud < opts.umbral) {
    return { empleado_id: mejor?.empleado_id ?? null, similitud, segundo: segundoS, aceptado: false, motivo: 'bajo_umbral' };
  }
  if (segundoS >= opts.umbral && similitud - segundoS < opts.margen) {
    return { empleado_id: mejor?.empleado_id ?? null, similitud, segundo: segundoS, aceptado: false, motivo: 'ambiguo' };
  }
  return { empleado_id: mejor?.empleado_id ?? null, similitud, segundo: segundoS, aceptado: true };
}

export function embeddingValido(v: unknown, dimension?: number): v is number[] {
  if (!Array.isArray(v) || v.length < 64 || v.length > 4096) return false;
  if (dimension && v.length !== dimension) return false;
  return v.every((n) => typeof n === 'number' && Number.isFinite(n));
}
