import * as XLSX from 'xlsx';
import { normalizarCedula, resolverOficio, whatsappInternacional } from '@/lib/rrhh/cargaMasivaObreros';
import type { CategoriaContratoObra, DatosTrabajadorContrato } from '@/lib/contratos-obra/tipos';

export const ENCABEZADOS_PLANTILLA_CONTRATO_OBRA = [
  'nombre',
  'apellido',
  'cédula',
  'WhatsApp',
  'email',
  'nacionalidad',
  'sexo',
  'estado civil',
  'domicilio',
  'oficio',
  'número y nivel en el tabulador',
  'categoría',
  'tareas del oficio',
  'conocimientos técnicos',
  'fecha de inicio',
  'si trabajó antes en el mismo oficio',
  'salario básico diario en Bs',
] as const;

export type FilaExcelContratoObra = DatosTrabajadorContrato & {
  filaExcel: number;
  errores: string[];
};

function sinAcentos(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

function pick(r: Record<string, unknown>, pred: (h: string) => boolean): string {
  for (const [k, v] of Object.entries(r)) {
    if (pred(sinAcentos(k))) return String(v ?? '').trim();
  }
  return '';
}

function parseCategoria(raw: string): CategoriaContratoObra | null {
  const t = sinAcentos(raw).replace(/[^a-z]/g, '');
  if (t === 'calificado' || t === 'clasificado' || t === 'calificada') return 'CALIFICADO';
  if (t === 'ayudante' || t === 'ayudanta') return 'AYUDANTE';
  return null;
}

function inferirCategoria(oficio: string, rawCat: string): CategoriaContratoObra | null {
  const c = parseCategoria(rawCat);
  if (c) return c;
  const cargo = resolverOficio(oficio);
  if (!cargo) return null;
  return cargo.nivel <= 4 ? 'AYUDANTE' : 'CALIFICADO';
}

function parseSexo(raw: string): 'M' | 'F' | '' {
  const t = sinAcentos(raw);
  if (t === 'f' || t === 'femenino' || t === 'femenina' || t === 'mujer') return 'F';
  if (t === 'm' || t === 'masculino' || t === 'hombre' || t === 'varon') return 'M';
  return '';
}

function parseSiNo(raw: string): boolean | null {
  const t = sinAcentos(raw);
  if (!t) return null;
  if (/^(si|sí|yes|true|1|x)$/.test(t)) return true;
  if (/^(no|false|0)$/.test(t)) return false;
  return null;
}

function parseFechaCelda(raw: string): string {
  const t = raw.trim();
  if (!t) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(t)) return t.slice(0, 10);
  const dmy = t.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  const n = Number(t);
  if (Number.isFinite(n) && n > 20_000 && n < 80_000) {
    const epoch = Date.UTC(1899, 11, 30) + Math.round(n) * 86_400_000;
    const dt = new Date(epoch);
    return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
  }
  return t;
}

function parseNumeroBs(raw: string): number | null {
  const t = raw.trim().replace(/\s/g, '').replace(/bs\.?/i, '');
  if (!t) return null;
  const normalized = t.includes(',') && !t.includes('.')
    ? t.replace(/\./g, '').replace(',', '.')
    : t.replace(/,/g, '');
  const n = Number(normalized);
  return Number.isFinite(n) ? n : null;
}

function splitTabulador(raw: string): { numero: string; nivel: string } {
  const t = raw.trim();
  if (!t) return { numero: '', nivel: '' };
  const m = t.match(/(\d+[.,]\d+|\d+)\s*[\/\-|,;]?\s*(?:nivel\s*)?(\d+)?/i);
  if (m) return { numero: (m[1] ?? '').replace(',', '.'), nivel: m[2] ?? '' };
  return { numero: t, nivel: '' };
}

export function filasExcelContratoObra(rows: Record<string, unknown>[]): FilaExcelContratoObra[] {
  return rows
    .map((r, i) => {
      const nombre = pick(r, (h) => h === 'nombre' || h.startsWith('nombre ') || h === 'nombres');
      const apellido = pick(r, (h) => h.includes('apellido'));
      const cedulaRaw = pick(r, (h) => h.includes('cedula') || h === 'ci' || h.startsWith('c.i'));
      const whatsappRaw = pick(r, (h) => h.includes('whatsapp') || h.includes('telefono') || h.includes('celular'));
      const email = pick(r, (h) => h.includes('email') || h.includes('correo'));
      const nacionalidad = pick(r, (h) => h.includes('nacionalidad'));
      const sexo = parseSexo(pick(r, (h) => h === 'sexo' || h.includes('genero')));
      const estadoCivil = pick(r, (h) => h.includes('estado civil') || h.includes('edo civil') || h === 'civil');
      const domicilio = pick(r, (h) => h.includes('domicilio') || h.includes('direccion'));
      const oficio = pick(r, (h) => h.includes('oficio') || (h.includes('cargo') && !h.includes('represent')));
      const tabRaw = pick(r, (h) => h.includes('tabulador') || h.includes('nivel') || h.includes('numero y nivel'));
      const catRaw = pick(r, (h) => h.includes('categoria') || h.includes('clasificacion'));
      const tareas = pick(r, (h) => h.includes('tarea'));
      const conocimientos = pick(r, (h) => h.includes('conocimiento'));
      const fechaInicio = parseFechaCelda(pick(r, (h) => h.includes('fecha') || h.includes('inicio')));
      const antes = parseSiNo(pick(r, (h) => h.includes('trabajo antes') || h.includes('antes en el mismo') || h.includes('mismo oficio')));
      const salario = parseNumeroBs(pick(r, (h) => h.includes('salario') || h.includes('basico diario')));
      const tab = splitTabulador(tabRaw);
      const categoria = inferirCategoria(oficio, catRaw);
      const cedula = normalizarCedula(cedulaRaw);
      const whatsapp = whatsappInternacional(whatsappRaw);
      const errores: string[] = [];
      if (nombre.trim().length < 2) errores.push('Falta el nombre');
      if (apellido.trim().length < 2) errores.push('Falta el apellido');
      if (!cedula) errores.push('Cédula inválida');
      if (!whatsapp) errores.push('WhatsApp inválido');
      if (!oficio.trim()) errores.push('Falta el oficio');
      if (!categoria) errores.push('Categoría debe ser CALIFICADO o AYUDANTE');
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errores.push('Email inválido');

      return {
        filaExcel: i + 2,
        nombre: nombre.trim(),
        apellido: apellido.trim(),
        cedula,
        whatsapp,
        email: email.trim(),
        nacionalidad: nacionalidad.trim(),
        sexo,
        estadoCivil: estadoCivil.trim(),
        domicilio: domicilio.trim(),
        oficio: oficio.trim(),
        tabuladorNumero: tab.numero,
        tabuladorNivel: tab.nivel,
        categoria: categoria ?? 'AYUDANTE',
        tareasOficio: tareas.trim(),
        conocimientosTecnicos: conocimientos.trim(),
        fechaInicio,
        trabajoAntesMismoOficio: antes,
        salarioBasicoDiarioBs: salario,
        errores,
      } satisfies FilaExcelContratoObra;
    })
    .filter((f) => f.nombre || f.apellido || f.cedula || f.oficio);
}

/** CSV sin coercionar teléfonos/tabulador a fechas (SheetJS convierte «+58 0000000002» en 2/1/58). */
function parseCsvFilas(text: string): Record<string, unknown>[] {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (!lines.length) return [];
  const headers = splitCsvLine(lines[0]!);
  return lines.slice(1).map((line) => {
    const cols = splitCsvLine(line);
    const row: Record<string, unknown> = {};
    headers.forEach((h, i) => {
      row[h] = cols[i] ?? '';
    });
    return row;
  });
}

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (quoted) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ',') {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

export function parseExcelContratoObra(buf: ArrayBuffer, filename?: string): {
  filas: FilaExcelContratoObra[];
  avisos: string[];
} {
  const esCsv = (filename ?? '').toLowerCase().endsWith('.csv');
  if (esCsv) {
    const rows = parseCsvFilas(new TextDecoder().decode(buf));
    return { filas: filasExcelContratoObra(rows), avisos: ['Hoja usada: CSV (texto, sin coercionar fechas).'] };
  }
  const wb = XLSX.read(buf, { type: 'array', cellDates: true });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) return { filas: [], avisos: ['El archivo no tiene hojas.'] };
  const ws = wb.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '', raw: false });
  return { filas: filasExcelContratoObra(rows), avisos: [`Hoja usada: «${sheetName}».`] };
}

export function generarPlantillaContratoObraXlsx(): ArrayBuffer {
  const ejemplo = [
    {
      nombre: 'Pedro José',
      apellido: 'Pérez Rojas',
      cédula: 'V-12345678',
      WhatsApp: '0414-1234567',
      email: 'pedro.perez@example.com',
      nacionalidad: 'venezolano',
      sexo: 'M',
      'estado civil': 'Soltero',
      domicilio: 'Calle El Ángel, Porlamar',
      oficio: 'Albañil de 1ra',
      'número y nivel en el tabulador': '5.1 / 5',
      categoría: 'CALIFICADO',
      'tareas del oficio': 'Ejecutar muros, encofrados y acabados de albañilería según planos',
      'conocimientos técnicos': 'Lectura de planos, dosificación de mezclas, nivelación',
      'fecha de inicio': '2026-08-04',
      'si trabajó antes en el mismo oficio': 'no',
      'salario básico diario en Bs': 2500.5,
    },
    {
      nombre: 'María Elena',
      apellido: 'González Díaz',
      cédula: 'V-25479932',
      WhatsApp: '0424-7654321',
      email: 'maria.gonzalez@example.com',
      nacionalidad: 'venezolana',
      sexo: 'F',
      'estado civil': 'Soltera',
      domicilio: 'Av. 4 de Mayo, Pampatar',
      oficio: 'AYUDANTE',
      'número y nivel en el tabulador': '2.1 / 2',
      categoría: 'AYUDANTE',
      'tareas del oficio': 'Apoyar al oficial en acarreo, limpieza y labores auxiliares de obra',
      'conocimientos técnicos': 'Uso de herramientas menores y EPP',
      'fecha de inicio': '2026-08-04',
      'si trabajó antes en el mismo oficio': 'sí',
      'salario básico diario en Bs': 1800,
    },
  ];
  const ws = XLSX.utils.json_to_sheet(ejemplo, { header: [...ENCABEZADOS_PLANTILLA_CONTRATO_OBRA] });
  ws['!cols'] = ENCABEZADOS_PLANTILLA_CONTRATO_OBRA.map((h) => ({ wch: Math.max(18, h.length + 4) }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Trabajadores');
  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as unknown;
  if (out instanceof ArrayBuffer) return out;
  if (out instanceof Uint8Array) {
    const copy = new Uint8Array(out.byteLength);
    copy.set(out);
    return copy.buffer;
  }
  if (Buffer.isBuffer(out)) {
    return out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength) as ArrayBuffer;
  }
  throw new Error('No se pudo generar la plantilla Excel');
}
