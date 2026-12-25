'use client';

/** Hoja de vida de empleado (adaptada de la del obrero) y test de los 4 colores. */

import { card, inp, lab, type EstadoBase } from './FormatosHojaVida';
import CampoParentesco from '@/components/registro/CampoParentesco';
import { OPCIONES_TIPO_SANGRE, esTipoSangreConocido, valorSelectTipoSangre } from '@/lib/registro/tipoSangre';

type SiNoV = '' | 'si' | 'no';

export type EmpleadoForm = {
  datosPersonales: {
    primerNombre: string; segundoNombre: string; primerApellido: string; segundoApellido: string;
    cedulaIdentidad: string; fechaNacimiento: string; edad: string; estadoCivil: string;
    lugarNacimiento: string; paisNacimiento: string; nacionalidad: string;
    celular: string; telHabitacion: string; correoElectronico: string; direccionDomicilio: string;
    inscripcionIvss: SiNoV; claseVisa: string; visaValidezHasta: string;
  };
  formacion: { nivelAcademico: string; tituloObtenido: string; institucion: string; anioGraduacion: string; cursosCertificaciones: string; idiomas: string; herramientasInformaticas: string };
  experiencia: Array<{ empresa: string; cargo: string; desde: string; hasta: string; funciones: string; motivoRetiro: string }>;
  referencias: Array<{ nombre: string; relacion: string; empresa: string; telefono: string }>;
  certificadoAntecedentesPenales: { antecedentesPenales: SiNoV; expedidoPor: string; fechaExpedicion: string };
  actividadGremial: { realizaActividad: SiNoV; federacionSindicatoGremio: string };
  salud: { tipoSangre: string; enfermedadesOAlergias: string };
  familiaresDependientes: Array<{ nombre: string; apellido: string; parentesco: string; fechaNacimiento: string }>;
  disponibilidad: string;
  aspiracionSalarial: string;
};

export function empleadoInicial(): EmpleadoForm {
  return {
    datosPersonales: {
      primerNombre: '', segundoNombre: '', primerApellido: '', segundoApellido: '', cedulaIdentidad: '', fechaNacimiento: '', edad: '', estadoCivil: '',
      lugarNacimiento: '', paisNacimiento: 'Venezuela', nacionalidad: 'Venezolana', celular: '', telHabitacion: '', correoElectronico: '', direccionDomicilio: '',
      inscripcionIvss: '', claseVisa: '', visaValidezHasta: '',
    },
    formacion: { nivelAcademico: '', tituloObtenido: '', institucion: '', anioGraduacion: '', cursosCertificaciones: '', idiomas: '', herramientasInformaticas: '' },
    experiencia: [{ empresa: '', cargo: '', desde: '', hasta: '', funciones: '', motivoRetiro: '' }],
    referencias: [{ nombre: '', relacion: '', empresa: '', telefono: '' }],
    certificadoAntecedentesPenales: { antecedentesPenales: '', expedidoPor: '', fechaExpedicion: '' },
    actividadGremial: { realizaActividad: '', federacionSindicatoGremio: '' },
    salud: { tipoSangre: '', enfermedadesOAlergias: '' },
    familiaresDependientes: [],
    disponibilidad: '',
    aspiracionSalarial: '',
  };
}

const NIVELES = ['Primaria', 'Bachillerato', 'Técnico medio', 'TSU', 'Universitario', 'Postgrado'];
const mini = 'rounded-lg border border-zinc-300 px-3 py-1 text-sm font-semibold text-sky-700';

function SiNo({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className={lab}>{label}
      <select className={inp} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">—</option>
        <option value="si">Sí</option>
        <option value="no">No</option>
      </select>
    </label>
  );
}

export function HojaEmpleado({ paso, h, setH, e }: { paso: 1 | 2 | 3; h: EmpleadoForm; setH: (h: EmpleadoForm) => void; e: EstadoBase }) {
  const dp = h.datosPersonales;
  const setDp = (k: string, v: string) => setH({ ...h, datosPersonales: { ...dp, [k]: v } });
  const txt = (label: string, k: string, extra: { type?: string; ph?: string } = {}) => (
    <label className={lab}>{label}<input className={inp} type={extra.type ?? 'text'} placeholder={extra.ph} value={(dp as unknown as Record<string, string>)[k] ?? ''} onChange={(ev) => setDp(k, ev.target.value)} /></label>
  );
  const fo = h.formacion;
  const setFo = (k: string, v: string) => setH({ ...h, formacion: { ...fo, [k]: v } });

  if (paso === 1) {
    return (
      <section className={card + ' space-y-3'}>
        <h2 className="text-lg font-bold text-zinc-900">I. Datos personales</h2>
        <p className="text-xs text-zinc-500">Hoja de vida del empleado.</p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {txt('Primer nombre *', 'primerNombre')}
          {txt('Segundo nombre', 'segundoNombre')}
          {txt('Primer apellido *', 'primerApellido')}
          {txt('Segundo apellido', 'segundoApellido')}
        </div>
        <label className={lab}>Cédula de identidad *
          <input className={inp} value={dp.cedulaIdentidad} onChange={(ev) => setDp('cedulaIdentidad', ev.target.value)} onBlur={() => e.verificarCedula()} placeholder="V-12345678" />
        </label>
        {e.cedulaMsg === 'ok' ? <p className="text-sm text-emerald-700">Cédula válida.</p> : e.cedulaMsg ? <p className="text-sm text-amber-700">{e.cedulaMsg}</p> : null}
        <div className="grid grid-cols-2 gap-3">
          {txt('Edad', 'edad')}
          <label className={lab}>Estado civil
            <select className={inp} value={dp.estadoCivil} onChange={(ev) => setDp('estadoCivil', ev.target.value)}>
              <option value="">—</option>
              {['Soltero(a)', 'Casado(a)', 'Unión estable', 'Divorciado(a)', 'Viudo(a)'].map((x) => <option key={x}>{x}</option>)}
            </select>
          </label>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {txt('Lugar de nacimiento', 'lugarNacimiento')}
          {txt('País de nacimiento', 'paisNacimiento')}
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {txt('Fecha de nacimiento', 'fechaNacimiento', { type: 'date' })}
          {txt('Nacionalidad', 'nacionalidad')}
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {txt('Celular *', 'celular', { type: 'tel', ph: '0414-1234567' })}
          {txt('Teléfono de habitación', 'telHabitacion', { type: 'tel' })}
        </div>
        {txt('Correo electrónico', 'correoElectronico', { type: 'email' })}
        <label className={lab}>Dirección de domicilio
          <textarea className={inp} rows={2} value={dp.direccionDomicilio} onChange={(ev) => setDp('direccionDomicilio', ev.target.value)} />
        </label>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <SiNo label="¿Inscrito en el IVSS?" value={dp.inscripcionIvss} onChange={(v) => setDp('inscripcionIvss', v)} />
          {txt('Clase de visa (si aplica)', 'claseVisa')}
          {txt('Vigencia de la visa', 'visaValidezHasta')}
        </div>
      </section>
    );
  }

  if (paso === 2) {
    return (
      <section className={card + ' space-y-3'}>
        <h2 className="text-lg font-bold text-zinc-900">II. Formación académica y experiencia</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className={lab}>Nivel académico
            <select className={inp} value={fo.nivelAcademico} onChange={(ev) => setFo('nivelAcademico', ev.target.value)}>
              <option value="">—</option>
              {NIVELES.map((x) => <option key={x}>{x}</option>)}
            </select>
          </label>
          <label className={lab}>Título obtenido<input className={inp} value={fo.tituloObtenido} onChange={(ev) => setFo('tituloObtenido', ev.target.value)} /></label>
          <label className={lab}>Institución<input className={inp} value={fo.institucion} onChange={(ev) => setFo('institucion', ev.target.value)} /></label>
          <label className={lab}>Año de graduación<input className={inp} value={fo.anioGraduacion} onChange={(ev) => setFo('anioGraduacion', ev.target.value)} /></label>
        </div>
        <label className={lab}>Cursos y certificaciones<textarea className={inp} rows={2} value={fo.cursosCertificaciones} onChange={(ev) => setFo('cursosCertificaciones', ev.target.value)} /></label>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className={lab}>Idiomas<input className={inp} value={fo.idiomas} onChange={(ev) => setFo('idiomas', ev.target.value)} placeholder="Español, inglés…" /></label>
          <label className={lab}>Herramientas informáticas<input className={inp} value={fo.herramientasInformaticas} onChange={(ev) => setFo('herramientasInformaticas', ev.target.value)} placeholder="Excel, Word, sistemas…" /></label>
        </div>
        <h3 className="pt-2 text-base font-bold text-zinc-900">Experiencia laboral</h3>
        {h.experiencia.map((x, i) => {
          const set = (k: string, v: string) => setH({ ...h, experiencia: h.experiencia.map((y, j) => (j === i ? { ...y, [k]: v } : y)) });
          return (
            <div key={i} className="space-y-2 rounded-xl border border-zinc-200 p-3">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <label className={lab}>Empresa<input className={inp} value={x.empresa} onChange={(ev) => set('empresa', ev.target.value)} /></label>
                <label className={lab}>Cargo<input className={inp} value={x.cargo} onChange={(ev) => set('cargo', ev.target.value)} /></label>
                <label className={lab}>Desde<input className={inp} value={x.desde} onChange={(ev) => set('desde', ev.target.value)} placeholder="mm/aaaa" /></label>
                <label className={lab}>Hasta<input className={inp} value={x.hasta} onChange={(ev) => set('hasta', ev.target.value)} placeholder="mm/aaaa o actual" /></label>
              </div>
              <label className={lab}>Funciones<textarea className={inp} rows={2} value={x.funciones} onChange={(ev) => set('funciones', ev.target.value)} /></label>
              <label className={lab}>Motivo de retiro<input className={inp} value={x.motivoRetiro} onChange={(ev) => set('motivoRetiro', ev.target.value)} /></label>
              {h.experiencia.length > 1 ? <button type="button" className={mini} onClick={() => setH({ ...h, experiencia: h.experiencia.filter((_, j) => j !== i) })}>Quitar</button> : null}
            </div>
          );
        })}
        {h.experiencia.length < 8 ? <button type="button" className={mini} onClick={() => setH({ ...h, experiencia: [...h.experiencia, { empresa: '', cargo: '', desde: '', hasta: '', funciones: '', motivoRetiro: '' }] })}>+ Agregar experiencia</button> : null}
      </section>
    );
  }

  const ap = h.certificadoAntecedentesPenales;
  return (
    <section className={card + ' space-y-3'}>
      <h2 className="text-lg font-bold text-zinc-900">III. Referencias y otros datos</h2>
      <h3 className="text-base font-bold text-zinc-900">Referencias</h3>
      {h.referencias.map((x, i) => {
        const set = (k: string, v: string) => setH({ ...h, referencias: h.referencias.map((y, j) => (j === i ? { ...y, [k]: v } : y)) });
        return (
          <div key={i} className="grid grid-cols-1 gap-2 rounded-xl border border-zinc-200 p-3 sm:grid-cols-2">
            <label className={lab}>Nombre<input className={inp} value={x.nombre} onChange={(ev) => set('nombre', ev.target.value)} /></label>
            <label className={lab}>Relación<input className={inp} value={x.relacion} onChange={(ev) => set('relacion', ev.target.value)} placeholder="Jefe anterior, compañero…" /></label>
            <label className={lab}>Empresa<input className={inp} value={x.empresa} onChange={(ev) => set('empresa', ev.target.value)} /></label>
            <label className={lab}>Teléfono<input className={inp} type="tel" value={x.telefono} onChange={(ev) => set('telefono', ev.target.value)} /></label>
            {h.referencias.length > 1 ? <button type="button" className={mini} onClick={() => setH({ ...h, referencias: h.referencias.filter((_, j) => j !== i) })}>Quitar</button> : null}
          </div>
        );
      })}
      {h.referencias.length < 6 ? <button type="button" className={mini} onClick={() => setH({ ...h, referencias: [...h.referencias, { nombre: '', relacion: '', empresa: '', telefono: '' }] })}>+ Agregar referencia</button> : null}

      <h3 className="pt-2 text-base font-bold text-zinc-900">Antecedentes penales</h3>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <SiNo label="¿Tiene antecedentes penales?" value={ap.antecedentesPenales} onChange={(v) => setH({ ...h, certificadoAntecedentesPenales: { ...ap, antecedentesPenales: v as SiNoV } })} />
        <label className={lab}>Expedido por<input className={inp} value={ap.expedidoPor} onChange={(ev) => setH({ ...h, certificadoAntecedentesPenales: { ...ap, expedidoPor: ev.target.value } })} /></label>
        <label className={lab}>Fecha de expedición<input className={inp} type="date" value={ap.fechaExpedicion} onChange={(ev) => setH({ ...h, certificadoAntecedentesPenales: { ...ap, fechaExpedicion: ev.target.value } })} /></label>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <SiNo label="¿Realiza actividad gremial?" value={h.actividadGremial.realizaActividad} onChange={(v) => setH({ ...h, actividadGremial: { ...h.actividadGremial, realizaActividad: v as SiNoV } })} />
        <label className={lab}>Federación, sindicato o gremio<input className={inp} value={h.actividadGremial.federacionSindicatoGremio} onChange={(ev) => setH({ ...h, actividadGremial: { ...h.actividadGremial, federacionSindicatoGremio: ev.target.value } })} /></label>
        <label className={lab}>Tipo de sangre
          <select className={inp} value={valorSelectTipoSangre(h.salud.tipoSangre)} onChange={(ev) => setH({ ...h, salud: { ...h.salud, tipoSangre: ev.target.value } })}>
            <option value="">Elige…</option>
            {OPCIONES_TIPO_SANGRE.map((o) => <option key={o.valor} value={o.valor}>{o.etiqueta}</option>)}
            {!esTipoSangreConocido(h.salud.tipoSangre) ? <option value={h.salud.tipoSangre}>{h.salud.tipoSangre}</option> : null}
          </select>
        </label>
        <label className={lab}>Enfermedades o alergias<input className={inp} value={h.salud.enfermedadesOAlergias} onChange={(ev) => setH({ ...h, salud: { ...h.salud, enfermedadesOAlergias: ev.target.value } })} /></label>
      </div>

      <h3 className="pt-2 text-base font-bold text-zinc-900">Familiares dependientes</h3>
      {h.familiaresDependientes.map((x, i) => {
        const set = (k: string, v: string) => setH({ ...h, familiaresDependientes: h.familiaresDependientes.map((y, j) => (j === i ? { ...y, [k]: v } : y)) });
        return (
          <div key={i} className="grid grid-cols-2 gap-2 rounded-xl border border-zinc-200 p-3">
            <label className={lab}>Nombre<input className={inp} value={x.nombre} onChange={(ev) => set('nombre', ev.target.value)} /></label>
            <label className={lab}>Apellido<input className={inp} value={x.apellido} onChange={(ev) => set('apellido', ev.target.value)} /></label>
            <div className={lab}>Parentesco<CampoParentesco inputClassName={inp} value={x.parentesco} onChange={(v) => set('parentesco', v)} /></div>
            <label className={lab}>Fecha de nacimiento<input className={inp} type="date" value={x.fechaNacimiento} onChange={(ev) => set('fechaNacimiento', ev.target.value)} /></label>
            <button type="button" className={mini} onClick={() => setH({ ...h, familiaresDependientes: h.familiaresDependientes.filter((_, j) => j !== i) })}>Quitar</button>
          </div>
        );
      })}
      {h.familiaresDependientes.length < 8 ? <button type="button" className={mini} onClick={() => setH({ ...h, familiaresDependientes: [...h.familiaresDependientes, { nombre: '', apellido: '', parentesco: '', fechaNacimiento: '' }] })}>+ Agregar familiar</button> : null}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className={lab}>Disponibilidad
          <select className={inp} value={h.disponibilidad} onChange={(ev) => setH({ ...h, disponibilidad: ev.target.value })}>
            <option value="">—</option>
            {['Inmediata', 'En 15 días', 'En 1 mes', 'A convenir'].map((x) => <option key={x}>{x}</option>)}
          </select>
        </label>
        <label className={lab}>Aspiración salarial (opcional)<input className={inp} value={h.aspiracionSalarial} onChange={(ev) => setH({ ...h, aspiracionSalarial: ev.target.value })} /></label>
      </div>
    </section>
  );
}

export type ItemColoresPublico = { id: string; frases: string[] };
export type RespColores = Record<string, { mas: number | null; menos: number | null }>;

/** Test de los 4 colores: en cada grupo se marca la frase que MÁS y la que MENOS se parece a la persona. */
export function TestColores({ items, resp, setResp }: { items: ItemColoresPublico[]; resp: RespColores; setResp: (r: RespColores) => void }) {
  const marcar = (id: string, campo: 'mas' | 'menos', k: number) => {
    const actual = resp[id] ?? { mas: null, menos: null };
    const otro = campo === 'mas' ? 'menos' : 'mas';
    const nuevo = { ...actual, [campo]: actual[campo] === k ? null : k };
    if (nuevo[campo] != null && nuevo[otro] === k) nuevo[otro] = null;
    setResp({ ...resp, [id]: nuevo });
  };
  return (
    <section className={card + ' space-y-4'}>
      <h2 className="text-lg font-bold text-zinc-900">Test de los 4 colores</h2>
      <p className="text-sm text-zinc-600">
        En cada grupo marca la frase que <b>más</b> se parece a ti y la que <b>menos</b> se parece a ti. No hay respuestas buenas ni malas; responde con sinceridad.
      </p>
      {items.map((it, n) => {
        const r = resp[it.id] ?? { mas: null, menos: null };
        return (
          <div key={it.id} className="rounded-xl border border-zinc-200 p-3">
            <p className="mb-2 text-sm font-bold text-zinc-700">Grupo {n + 1} de {items.length}</p>
            <div className="grid grid-cols-[1fr_3.2rem_3.2rem] items-center gap-1 text-xs font-semibold text-zinc-500">
              <span />
              <span className="text-center">Más</span>
              <span className="text-center">Menos</span>
            </div>
            {it.frases.map((f, k) => (
              <div key={k} className="grid grid-cols-[1fr_3.2rem_3.2rem] items-center gap-1 border-t border-zinc-100 py-1.5">
                <span className="text-base text-zinc-900">{f}</span>
                <button type="button" aria-label={'Más: ' + f} onClick={() => marcar(it.id, 'mas', k)}
                  className={'mx-auto flex h-9 w-9 items-center justify-center rounded-full border text-sm font-bold ' + (r.mas === k ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-zinc-300 bg-white text-zinc-400')}>+</button>
                <button type="button" aria-label={'Menos: ' + f} onClick={() => marcar(it.id, 'menos', k)}
                  className={'mx-auto flex h-9 w-9 items-center justify-center rounded-full border text-sm font-bold ' + (r.menos === k ? 'border-rose-600 bg-rose-600 text-white' : 'border-zinc-300 bg-white text-zinc-400')}>−</button>
              </div>
            ))}
          </div>
        );
      })}
    </section>
  );
}
