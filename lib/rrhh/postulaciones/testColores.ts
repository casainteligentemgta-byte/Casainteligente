/**
 * Test de los 4 colores (perfil de comportamiento tipo DISC), versión corta.
 * Rojo = dominante, Amarillo = influyente, Verde = estable, Azul = concienzudo.
 *
 * Ítems originales escritos para Casa Inteligente (no copiados de instrumentos comerciales).
 * 12 grupos de elección forzada: en cada grupo la persona elige la frase que MÁS se parece
 * a ella y la que MENOS se parece. Cada frase suma a un color.
 */

export type Color = 'rojo' | 'amarillo' | 'verde' | 'azul';
export const COLORES: Color[] = ['rojo', 'amarillo', 'verde', 'azul'];
export const NOMBRE_COLOR: Record<Color, string> = {
  rojo: 'Rojo · Dominante',
  amarillo: 'Amarillo · Influyente',
  verde: 'Verde · Estable',
  azul: 'Azul · Concienzudo',
};
export const DESCRIPCION_COLOR: Record<Color, string> = {
  rojo: 'Decidido, directo, orientado a resultados y a tomar el mando.',
  amarillo: 'Sociable, entusiasta, comunicativo y persuasivo.',
  verde: 'Paciente, colaborador, constante y buen compañero de equipo.',
  azul: 'Preciso, ordenado, cuidadoso con los detalles y las normas.',
};

export type ItemColores = { id: string; frases: Array<{ texto: string; color: Color }> };

export const ITEMS_COLORES: ItemColores[] = [
  { id: 'c01', frases: [
    { texto: 'Tomo decisiones rápido', color: 'rojo' },
    { texto: 'Animo a los demás', color: 'amarillo' },
    { texto: 'Mantengo la calma', color: 'verde' },
    { texto: 'Reviso los detalles', color: 'azul' },
  ] },
  { id: 'c02', frases: [
    { texto: 'Me gusta dirigir', color: 'rojo' },
    { texto: 'Me gusta conversar', color: 'amarillo' },
    { texto: 'Me gusta ayudar', color: 'verde' },
    { texto: 'Me gusta hacer las cosas bien', color: 'azul' },
  ] },
  { id: 'c03', frases: [
    { texto: 'Soy directo al hablar', color: 'rojo' },
    { texto: 'Soy expresivo', color: 'amarillo' },
    { texto: 'Soy paciente', color: 'verde' },
    { texto: 'Soy cuidadoso', color: 'azul' },
  ] },
  { id: 'c04', frases: [
    { texto: 'Acepto retos difíciles', color: 'rojo' },
    { texto: 'Hago amigos con facilidad', color: 'amarillo' },
    { texto: 'Soy constante en mi trabajo', color: 'verde' },
    { texto: 'Sigo los procedimientos', color: 'azul' },
  ] },
  { id: 'c05', frases: [
    { texto: 'Busco resultados', color: 'rojo' },
    { texto: 'Busco reconocimiento', color: 'amarillo' },
    { texto: 'Busco armonía', color: 'verde' },
    { texto: 'Busco exactitud', color: 'azul' },
  ] },
  { id: 'c06', frases: [
    { texto: 'Me gusta competir', color: 'rojo' },
    { texto: 'Me gusta motivar', color: 'amarillo' },
    { texto: 'Me gusta cooperar', color: 'verde' },
    { texto: 'Me gusta analizar', color: 'azul' },
  ] },
  { id: 'c07', frases: [
    { texto: 'Actúo con rapidez', color: 'rojo' },
    { texto: 'Soy optimista', color: 'amarillo' },
    { texto: 'Soy tranquilo', color: 'verde' },
    { texto: 'Soy ordenado', color: 'azul' },
  ] },
  { id: 'c08', frases: [
    { texto: 'Digo lo que pienso', color: 'rojo' },
    { texto: 'Contagio entusiasmo', color: 'amarillo' },
    { texto: 'Escucho con atención', color: 'verde' },
    { texto: 'Pienso antes de actuar', color: 'azul' },
  ] },
  { id: 'c09', frases: [
    { texto: 'Tomo el control si hace falta', color: 'rojo' },
    { texto: 'Me adapto a gente nueva', color: 'amarillo' },
    { texto: 'Soy leal al equipo', color: 'verde' },
    { texto: 'Cumplo las normas de seguridad', color: 'azul' },
  ] },
  { id: 'c10', frases: [
    { texto: 'Prefiero decidir yo', color: 'rojo' },
    { texto: 'Prefiero trabajar con gente', color: 'amarillo' },
    { texto: 'Prefiero un ritmo estable', color: 'verde' },
    { texto: 'Prefiero tener todo planificado', color: 'azul' },
  ] },
  { id: 'c11', frases: [
    { texto: 'Soy exigente', color: 'rojo' },
    { texto: 'Soy alegre', color: 'amarillo' },
    { texto: 'Soy comprensivo', color: 'verde' },
    { texto: 'Soy meticuloso', color: 'azul' },
  ] },
  { id: 'c12', frases: [
    { texto: 'Resuelvo problemas de frente', color: 'rojo' },
    { texto: 'Convenzo con facilidad', color: 'amarillo' },
    { texto: 'Evito los conflictos', color: 'verde' },
    { texto: 'Reviso antes de entregar', color: 'azul' },
  ] },
];

export type RespuestaColores = { mas: number | null; menos: number | null };

export type ResultadoColores = {
  puntajes: Record<Color, number>;
  porcentajes: Record<Color, number>;
  dominante: Color | null;
  secundario: Color | null;
  respuestas: Array<{ item: string; mas: Color | null; menos: Color | null }>;
  completos: number;
};

/** Corrige el test. "Más" suma 1 al color; "menos" resta 1. Se desplaza para que no haya negativos. */
export function corregirColores(entrada: unknown): ResultadoColores {
  const src = entrada && typeof entrada === 'object' ? (entrada as Record<string, { mas?: unknown; menos?: unknown }>) : {};
  const bruto: Record<Color, number> = { rojo: 0, amarillo: 0, verde: 0, azul: 0 };
  const respuestas: ResultadoColores['respuestas'] = [];
  let completos = 0;
  for (const it of ITEMS_COLORES) {
    const r = src[it.id] ?? {};
    const mas = Number(r.mas);
    const menos = Number(r.menos);
    const okMas = Number.isInteger(mas) && mas >= 0 && mas < it.frases.length;
    const okMenos = Number.isInteger(menos) && menos >= 0 && menos < it.frases.length && menos !== mas;
    const cMas = okMas ? it.frases[mas].color : null;
    const cMenos = okMenos ? it.frases[menos].color : null;
    if (cMas) bruto[cMas] += 1;
    if (cMenos) bruto[cMenos] -= 1;
    if (cMas && cMenos) completos++;
    respuestas.push({ item: it.id, mas: cMas, menos: cMenos });
  }
  const min = Math.min(...COLORES.map((c) => bruto[c]));
  const puntajes = Object.fromEntries(COLORES.map((c) => [c, bruto[c] - min])) as Record<Color, number>;
  const total = COLORES.reduce((a, c) => a + puntajes[c], 0);
  const porcentajes = Object.fromEntries(COLORES.map((c) => [c, total ? Math.round((puntajes[c] / total) * 100) : 0])) as Record<Color, number>;
  const orden = [...COLORES].sort((a, b) => puntajes[b] - puntajes[a]);
  return {
    puntajes,
    porcentajes,
    dominante: completos ? orden[0] : null,
    secundario: completos && puntajes[orden[1]] > 0 ? orden[1] : null,
    respuestas,
    completos,
  };
}

export function faltanColores(entrada: unknown): number {
  return ITEMS_COLORES.length - corregirColores(entrada).completos;
}

/** Versión pública: frases sin indicar a qué color pertenecen. */
export function itemsColoresPublicos() {
  return ITEMS_COLORES.map((it) => ({ id: it.id, frases: it.frases.map((f) => f.texto) }));
}
