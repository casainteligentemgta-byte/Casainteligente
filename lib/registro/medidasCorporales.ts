/**
 * Peso y estatura de la hoja de vida.
 * ci_empleados.estatura_m era numeric(5,3): un valor en centímetros (p. ej. 170) provocaba «numeric field overflow».
 * Se acepta estatura en metros (1,70) o en centímetros (170) y se guarda siempre en metros.
 */
function numero(v: unknown): number | null {
  const s = String(v ?? '').trim().replace(',', '.').replace(/[^0-9.\-]/g, '');
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export type MedidaNormalizada = { valor: number | null; error: string | null };

/** Estatura en metros, entre 0,50 y 2,50. Valores de 50 a 250 se interpretan como centímetros. */
export function normalizarEstaturaM(v: unknown): MedidaNormalizada {
  const texto = String(v ?? '').trim();
  if (!texto) return { valor: null, error: null };
  let n = numero(texto);
  if (n == null) return { valor: null, error: 'La estatura debe ser un número, por ejemplo 1,70 (metros) o 170 (centímetros).' };
  if (/cm/i.test(texto) || (n >= 50 && n <= 250)) n = n / 100;
  n = Math.round(n * 1000) / 1000;
  if (n < 0.5 || n > 2.5) {
    return { valor: null, error: 'Revisa la estatura: escríbela en metros (por ejemplo 1,70) o en centímetros (por ejemplo 170).' };
  }
  return { valor: n, error: null };
}

/** Peso en kg, entre 20 y 400. */
export function normalizarPesoKg(v: unknown): MedidaNormalizada {
  const texto = String(v ?? '').trim();
  if (!texto) return { valor: null, error: null };
  const n = numero(texto);
  if (n == null) return { valor: null, error: 'El peso debe ser un número en kilogramos, por ejemplo 72.' };
  const r = Math.round(n * 100) / 100;
  if (r < 20 || r > 400) return { valor: null, error: 'Revisa el peso: escríbelo en kilogramos, por ejemplo 72.' };
  return { valor: r, error: null };
}

/** Mensaje para el candidato: nunca mostrar el error crudo de la base de datos. */
export function mensajeErrorGuardadoPostulacion(mensaje: string | null | undefined): string {
  const m = String(mensaje ?? '').toLowerCase();
  if (m.includes('numeric field overflow') || m.includes('out of range')) {
    return 'Uno de los números de la planilla (peso o estatura) está fuera de rango. Revisa la pestaña Medidas: estatura en metros (1,70) y peso en kg (72).';
  }
  if (m.includes('invalid input syntax') || m.includes('date/time')) {
    return 'Hay un dato con formato incorrecto (revisa las fechas y los números). Corrígelo e intenta de nuevo.';
  }
  if (m.includes('failed to fetch') || m.includes('network')) {
    return 'No hay conexión con el servidor. Revisa tu internet e intenta de nuevo.';
  }
  return 'No se pudo guardar la postulación. Revisa los datos e intenta de nuevo; si sigue fallando, avisa a Recursos Humanos.';
}
