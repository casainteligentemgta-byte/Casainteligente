'use client';

import CampoParentesco from '@/components/registro/CampoParentesco';
import { OPCIONES_TIPO_SANGRE, esTipoSangreConocido, valorSelectTipoSangre } from '@/lib/registro/tipoSangre';

/** Piezas del formulario público: hoja de vida fija del obrero (Gaceta) y plantilla de técnico/oficina. */

export type TipoCampo =
  | 'texto' | 'texto_largo' | 'numero' | 'fecha' | 'lista' | 'archivo' | 'si_no'
  | 'formacion' | 'experiencia' | 'referencias' | 'documentos';
export type Campo = { clave: string; etiqueta: string; tipo: TipoCampo; requerido: boolean; opciones?: string[]; nucleo?: boolean; base?: boolean; ayuda?: string };
export type Archivo = { tipo: string; path: string; nombre: string; mime: string };

export const inp =
  'mt-1 block w-full min-h-[2.75rem] rounded-xl border border-zinc-300 bg-white px-3 py-2 text-base text-zinc-900 outline-none focus:border-sky-500';
export const lab = 'block text-sm font-semibold text-zinc-700';
export const card = 'rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm';

type Exp = { empresa: string; cargo: string; desde: string; hasta: string; descripcion: string };
type Ref = { nombre: string; relacion: string; telefono: string };
type For = { nivel: string; institucion: string; titulo: string; anio: string };
const NIVELES = ['Ninguno', 'Primaria', 'Bachillerato', 'Técnico medio', 'TSU', 'Universitario', 'Postgrado'];

export type EstadoBase = {
  dp: { nombres: string; apellidos: string; cedula: string; fechaNacimiento: string; estadoCivil: string; nacionalidad: string; direccion: string };
  setDp: (v: EstadoBase['dp']) => void;
  ct: { telefono: string; email: string; emergenciaNombre: string; emergenciaTelefono: string };
  setCt: (v: EstadoBase['ct']) => void;
  formacion: For[]; setFormacion: (v: For[]) => void;
  cursos: string; setCursos: (v: string) => void;
  experiencia: Exp[]; setExperiencia: (v: Exp[]) => void;
  referencias: Ref[]; setReferencias: (v: Ref[]) => void;
  habilidades: string; setHabilidades: (v: string) => void;
  disponibilidad: string; setDisponibilidad: (v: string) => void;
  cedulaMsg: string | null;
  verificarCedula: () => void;
  archivos: Archivo[];
  subiendo: string | null;
  subir: (tipo: string, file: File | undefined) => void;
};

const req = (c: Campo) => (c.requerido || c.nucleo ? ' *' : '');

/** Renderiza la plantilla de técnico/oficina en el orden definido por RRHH. */
export function CamposPlantilla({ campos, e, propios, setPropio }: { campos: Campo[]; e: EstadoBase; propios: Record<string, string>; setPropio: (k: string, v: string) => void }) {
  return (
    <section className={card + ' space-y-3'}>
      <h2 className="text-lg font-bold text-zinc-900">Hoja de vida</h2>
      {campos.map((c) => {
        const k = c.clave;
        if (c.base) {
          switch (k) {
            case 'nombres':
            case 'apellidos':
              return <label key={k} className={lab}>{c.etiqueta} *<input className={inp} value={e.dp[k]} onChange={(ev) => e.setDp({ ...e.dp, [k]: ev.target.value })} /></label>;
            case 'cedula':
              return (
                <div key={k}>
                  <label className={lab}>{c.etiqueta} *
                    <input className={inp} value={e.dp.cedula} onChange={(ev) => e.setDp({ ...e.dp, cedula: ev.target.value })} onBlur={() => e.verificarCedula()} placeholder="V-12345678" />
                  </label>
                  {e.cedulaMsg === 'ok' ? <p className="text-sm text-emerald-700">Cédula válida.</p> : e.cedulaMsg ? <p className="text-sm text-amber-700">{e.cedulaMsg}</p> : null}
                </div>
              );
            case 'telefono':
              return <label key={k} className={lab}>{c.etiqueta} *<input className={inp} type="tel" value={e.ct.telefono} onChange={(ev) => e.setCt({ ...e.ct, telefono: ev.target.value })} placeholder="0414-1234567" /></label>;
            case 'fechaNacimiento':
              return <label key={k} className={lab}>{c.etiqueta}{req(c)}<input type="date" className={inp} value={e.dp.fechaNacimiento} onChange={(ev) => e.setDp({ ...e.dp, fechaNacimiento: ev.target.value })} /></label>;
            case 'estadoCivil':
              return (
                <label key={k} className={lab}>{c.etiqueta}{req(c)}
                  <select className={inp} value={e.dp.estadoCivil} onChange={(ev) => e.setDp({ ...e.dp, estadoCivil: ev.target.value })}>
                    <option value="">—</option>
                    {(c.opciones ?? []).map((x) => <option key={x}>{x}</option>)}
                  </select>
                </label>
              );
            case 'nacionalidad':
              return <label key={k} className={lab}>{c.etiqueta}{req(c)}<input className={inp} value={e.dp.nacionalidad} onChange={(ev) => e.setDp({ ...e.dp, nacionalidad: ev.target.value })} /></label>;
            case 'direccion':
              return <label key={k} className={lab}>{c.etiqueta}{req(c)}<textarea className={inp} rows={2} value={e.dp.direccion} onChange={(ev) => e.setDp({ ...e.dp, direccion: ev.target.value })} /></label>;
            case 'email':
              return <label key={k} className={lab}>{c.etiqueta}{req(c)}<input className={inp} type="email" value={e.ct.email} onChange={(ev) => e.setCt({ ...e.ct, email: ev.target.value })} /></label>;
            case 'emergenciaNombre':
            case 'emergenciaTelefono':
              return <label key={k} className={lab}>{c.etiqueta}{req(c)}<input className={inp} value={e.ct[k]} onChange={(ev) => e.setCt({ ...e.ct, [k]: ev.target.value })} /></label>;
            case 'cursos':
              return <label key={k} className={lab}>{c.etiqueta}{req(c)}<textarea className={inp} rows={2} value={e.cursos} onChange={(ev) => e.setCursos(ev.target.value)} /></label>;
            case 'habilidades':
              return <label key={k} className={lab}>{c.etiqueta}{req(c)}<textarea className={inp} rows={2} value={e.habilidades} onChange={(ev) => e.setHabilidades(ev.target.value)} /></label>;
            case 'disponibilidad':
              return (
                <label key={k} className={lab}>{c.etiqueta}{req(c)}
                  <select className={inp} value={e.disponibilidad} onChange={(ev) => e.setDisponibilidad(ev.target.value)}>
                    <option value="">—</option>
                    {(c.opciones ?? []).map((x) => <option key={x}>{x}</option>)}
                  </select>
                </label>
              );
            case 'formacion':
              return (
                <div key={k} className="space-y-2">
                  <p className={lab}>{c.etiqueta}{req(c)}</p>
                  {e.formacion.map((f, i) => (
                    <div key={i} className="space-y-2 rounded-xl bg-zinc-50 p-3">
                      <select className={inp} value={f.nivel} onChange={(ev) => e.setFormacion(e.formacion.map((x, j) => (j === i ? { ...x, nivel: ev.target.value } : x)))}>
                        <option value="">Nivel de instrucción</option>
                        {NIVELES.map((n) => <option key={n}>{n}</option>)}
                      </select>
                      <input className={inp} placeholder="Institución" value={f.institucion} onChange={(ev) => e.setFormacion(e.formacion.map((x, j) => (j === i ? { ...x, institucion: ev.target.value } : x)))} />
                      <div className="grid grid-cols-3 gap-2">
                        <input className={inp + ' col-span-2'} placeholder="Título u oficio" value={f.titulo} onChange={(ev) => e.setFormacion(e.formacion.map((x, j) => (j === i ? { ...x, titulo: ev.target.value } : x)))} />
                        <input className={inp} placeholder="Año" inputMode="numeric" value={f.anio} onChange={(ev) => e.setFormacion(e.formacion.map((x, j) => (j === i ? { ...x, anio: ev.target.value } : x)))} />
                      </div>
                    </div>
                  ))}
                  <button type="button" className="text-sm font-semibold text-sky-700" onClick={() => e.setFormacion([...e.formacion, { nivel: '', institucion: '', titulo: '', anio: '' }])}>+ Agregar estudio</button>
                </div>
              );
            case 'experiencia':
              return (
                <div key={k} className="space-y-2">
                  <p className={lab}>{c.etiqueta}{req(c)}</p>
                  {e.experiencia.map((x, i) => (
                    <div key={i} className="space-y-2 rounded-xl bg-zinc-50 p-3">
                      <input className={inp} placeholder="Empresa" value={x.empresa} onChange={(ev) => e.setExperiencia(e.experiencia.map((y, j) => (j === i ? { ...y, empresa: ev.target.value } : y)))} />
                      <input className={inp} placeholder="Cargo u oficio" value={x.cargo} onChange={(ev) => e.setExperiencia(e.experiencia.map((y, j) => (j === i ? { ...y, cargo: ev.target.value } : y)))} />
                      <div className="grid grid-cols-2 gap-2">
                        <input className={inp} placeholder="Desde (año)" value={x.desde} onChange={(ev) => e.setExperiencia(e.experiencia.map((y, j) => (j === i ? { ...y, desde: ev.target.value } : y)))} />
                        <input className={inp} placeholder="Hasta (año)" value={x.hasta} onChange={(ev) => e.setExperiencia(e.experiencia.map((y, j) => (j === i ? { ...y, hasta: ev.target.value } : y)))} />
                      </div>
                      <textarea className={inp} rows={2} placeholder="¿Qué hacías?" value={x.descripcion} onChange={(ev) => e.setExperiencia(e.experiencia.map((y, j) => (j === i ? { ...y, descripcion: ev.target.value } : y)))} />
                    </div>
                  ))}
                  <button type="button" className="text-sm font-semibold text-sky-700" onClick={() => e.setExperiencia([...e.experiencia, { empresa: '', cargo: '', desde: '', hasta: '', descripcion: '' }])}>+ Agregar experiencia</button>
                </div>
              );
            case 'referencias':
              return (
                <div key={k} className="space-y-2">
                  <p className={lab}>{c.etiqueta}{req(c)}</p>
                  {e.referencias.map((r, i) => (
                    <div key={i} className="space-y-2 rounded-xl bg-zinc-50 p-3">
                      <input className={inp} placeholder="Nombre" value={r.nombre} onChange={(ev) => e.setReferencias(e.referencias.map((y, j) => (j === i ? { ...y, nombre: ev.target.value } : y)))} />
                      <input className={inp} placeholder="Relación (jefe anterior, compañero…)" value={r.relacion} onChange={(ev) => e.setReferencias(e.referencias.map((y, j) => (j === i ? { ...y, relacion: ev.target.value } : y)))} />
                      <input className={inp} type="tel" placeholder="Teléfono" value={r.telefono} onChange={(ev) => e.setReferencias(e.referencias.map((y, j) => (j === i ? { ...y, telefono: ev.target.value } : y)))} />
                    </div>
                  ))}
                  <button type="button" className="text-sm font-semibold text-sky-700" onClick={() => e.setReferencias([...e.referencias, { nombre: '', relacion: '', telefono: '' }])}>+ Agregar referencia</button>
                </div>
              );
            case 'documentos':
              return (
                <div key={k} className="space-y-2">
                  <p className={lab}>{c.etiqueta}{c.requerido ? ' *' : ''}</p>
                  <Subidas e={e} />
                </div>
              );
            default:
              return null;
          }
        }
        // Campo propio de la plantilla
        const v = propios[k] ?? '';
        const set = (x: string) => setPropio(k, x);
        if (c.tipo === 'archivo') {
          const a = e.archivos.find((x) => x.tipo === 'campo_' + k);
          return (
            <label key={k} className={lab}>{c.etiqueta}{req(c)}
              <input type="file" accept="image/*,application/pdf" className="mt-1 block w-full text-sm" onChange={(ev) => e.subir('campo_' + k, ev.target.files?.[0])} />
              {e.subiendo === 'campo_' + k ? <span className="text-xs text-zinc-500">Subiendo…</span> : a ? <span className="text-xs text-emerald-700">✓ {a.nombre || 'Archivo cargado'}</span> : null}
              {c.ayuda ? <span className="block text-xs font-normal text-zinc-500">{c.ayuda}</span> : null}
            </label>
          );
        }
        if (c.tipo === 'lista' || c.tipo === 'si_no') {
          const ops = c.tipo === 'si_no' ? ['Sí', 'No'] : c.opciones ?? [];
          return (
            <label key={k} className={lab}>{c.etiqueta}{req(c)}
              <select className={inp} value={v} onChange={(ev) => set(ev.target.value)}>
                <option value="">—</option>
                {ops.map((x) => <option key={x}>{x}</option>)}
              </select>
            </label>
          );
        }
        if (c.tipo === 'texto_largo') return <label key={k} className={lab}>{c.etiqueta}{req(c)}<textarea className={inp} rows={3} value={v} onChange={(ev) => set(ev.target.value)} /></label>;
        return (
          <label key={k} className={lab}>{c.etiqueta}{req(c)}
            <input className={inp} type={c.tipo === 'fecha' ? 'date' : 'text'} inputMode={c.tipo === 'numero' ? 'decimal' : undefined} value={v} onChange={(ev) => set(ev.target.value)} />
            {c.ayuda ? <span className="block text-xs font-normal text-zinc-500">{c.ayuda}</span> : null}
          </label>
        );
      })}
    </section>
  );
}

export function Subidas({ e }: { e: Pick<EstadoBase, 'archivos' | 'subiendo' | 'subir'> }) {
  return (
    <>
      {([['foto', 'Foto tipo carnet', 'image/*'], ['cedula', 'Foto de la cédula', 'image/*'], ['cv', 'Currículum (PDF o imagen)', 'image/*,application/pdf']] as const).map(([tipo, label, accept]) => {
        const a = e.archivos.find((x) => x.tipo === tipo);
        return (
          <label key={tipo} className={lab}>
            {label}
            <input type="file" accept={accept} className="mt-1 block w-full text-sm" onChange={(ev) => e.subir(tipo, ev.target.files?.[0])} />
            {e.subiendo === tipo ? <span className="text-xs text-zinc-500">Subiendo…</span> : a ? <span className="text-xs text-emerald-700">✓ {a.nombre || 'Archivo cargado'}</span> : null}
          </label>
        );
      })}
    </>
  );
}

// ── Hoja de vida fija del obrero (Gaceta Oficial) ─────────────────────────

export type GacetaForm = {
  datosPersonales: Record<string, string>;
  certificadoAntecedentesPenales: Record<string, string>;
  instruccionCapacitacion: { sabeLeer: string; instruccionPrimaria: boolean; instruccionSecundaria: boolean; tecnica: boolean; superior: boolean; profesionUOficioActual: string };
  actividadGremial: Record<string, string>;
  antecedentesMedicos: Record<string, string>;
  pesoMedidas: Record<string, string>;
  familiaresDependientes: Array<{ nombre: string; apellido: string; parentesco: string; fechaNacimiento: string; noAplica: boolean; observaciones: string }>;
  trabajosPrevios: Array<{ empresaPatrono: string; lugar: string; oficioOCargo: string; duracion: string; fechaRetiro: string; motivoRetiro: string }>;
};

export function gacetaInicial(): GacetaForm {
  return {
    datosPersonales: { primerNombre: '', segundoNombre: '', primerApellido: '', segundoApellido: '', cedulaIdentidad: '', edad: '', estadoCivil: '', lugarNacimiento: '', paisNacimiento: 'Venezuela', fechaNacimiento: '', nacionalidad: 'Venezolana', celular: '', telHabitacion: '', correoElectronico: '', direccionDomicilio: '', inscripcionIvss: '', zurdo: '', claseVisa: '', visaValidezHasta: '' },
    certificadoAntecedentesPenales: { antecedentesPenales: '', expedidoPor: '', lugar: '', fechaExpedicion: '' },
    instruccionCapacitacion: { sabeLeer: '', instruccionPrimaria: false, instruccionSecundaria: false, tecnica: false, superior: false, profesionUOficioActual: '' },
    actividadGremial: { realizaActividad: '', federacionSindicatoGremio: '', cargoQueEjerce: '' },
    antecedentesMedicos: { examenMedicoPrevio: '', efectuadoPor: '', fechaExamenMedico: '', tipoSangre: '', enfermedadesPadecidas: '', incapacidadesFisicasOFuncionales: '' },
    pesoMedidas: { peso: '', estatura: '', tallaCamisa: '', tallaPantalon: '', tallaBragas: '', medidaBotas: '', observaciones: '' },
    familiaresDependientes: [],
    trabajosPrevios: [],
  };
}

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

export function HojaObreroGaceta({ paso, g, setG, e }: { paso: 1 | 2 | 3; g: GacetaForm; setG: (g: GacetaForm) => void; e: EstadoBase }) {
  const dp = g.datosPersonales;
  const setDp = (k: string, v: string) => setG({ ...g, datosPersonales: { ...dp, [k]: v } });
  const txt = (label: string, k: string, extra: { type?: string; ph?: string } = {}) => (
    <label className={lab}>{label}<input className={inp} type={extra.type ?? 'text'} placeholder={extra.ph} value={dp[k] ?? ''} onChange={(ev) => setDp(k, ev.target.value)} /></label>
  );

  if (paso === 1) {
    return (
      <section className={card + ' space-y-3'}>
        <h2 className="text-lg font-bold text-zinc-900">I. Datos personales</h2>
        <p className="text-xs text-zinc-500">Hoja de vida del obrero · formato de la Gaceta Oficial (CCT construcción).</p>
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
        {txt('Celular *', 'celular', { type: 'tel', ph: '0414-1234567' })}
        {txt('Teléfono de habitación', 'telHabitacion', { type: 'tel' })}
        {txt('Correo electrónico', 'correoElectronico', { type: 'email' })}
        <label className={lab}>Dirección / domicilio<textarea className={inp} rows={2} value={dp.direccionDomicilio} onChange={(ev) => setDp('direccionDomicilio', ev.target.value)} /></label>
        <div className="grid grid-cols-2 gap-3">
          <SiNo label="Inscripción IVSS" value={dp.inscripcionIvss} onChange={(v) => setDp('inscripcionIvss', v)} />
          <SiNo label="Zurdo" value={dp.zurdo} onChange={(v) => setDp('zurdo', v)} />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {txt('Clase de visa (si aplica)', 'claseVisa')}
          {txt('Validez de la visa hasta', 'visaValidezHasta')}
        </div>
      </section>
    );
  }

  if (paso === 2) {
    const ap = g.certificadoAntecedentesPenales;
    const setAp = (k: string, v: string) => setG({ ...g, certificadoAntecedentesPenales: { ...ap, [k]: v } });
    const ins = g.instruccionCapacitacion;
    const gr = g.actividadGremial;
    return (
      <div className="space-y-4">
        <section className={card + ' space-y-3'}>
          <h2 className="text-lg font-bold text-zinc-900">Instrucción</h2>
          <SiNo label="Sabe leer" value={ins.sabeLeer} onChange={(v) => setG({ ...g, instruccionCapacitacion: { ...ins, sabeLeer: v } })} />
          <div className="grid grid-cols-2 gap-2">
            {([['instruccionPrimaria', 'Instrucción primaria'], ['instruccionSecundaria', 'Instrucción secundaria'], ['tecnica', 'Técnica'], ['superior', 'Superior']] as const).map(([k, l]) => (
              <label key={k} className="flex min-h-[2.75rem] items-center gap-2 rounded-xl border border-zinc-200 px-3 text-sm text-zinc-800">
                <input type="checkbox" className="h-5 w-5" checked={ins[k]} onChange={(ev) => setG({ ...g, instruccionCapacitacion: { ...ins, [k]: ev.target.checked } })} />
                {l}
              </label>
            ))}
          </div>
          <label className={lab}>Profesión u oficio actual<input className={inp} value={ins.profesionUOficioActual} onChange={(ev) => setG({ ...g, instruccionCapacitacion: { ...ins, profesionUOficioActual: ev.target.value } })} /></label>
        </section>
        <section className={card + ' space-y-3'}>
          <h2 className="text-lg font-bold text-zinc-900">Antecedentes penales</h2>
          <SiNo label="¿Tiene certificado de antecedentes penales?" value={ap.antecedentesPenales} onChange={(v) => setAp('antecedentesPenales', v)} />
          <label className={lab}>Expedido por<input className={inp} value={ap.expedidoPor} onChange={(ev) => setAp('expedidoPor', ev.target.value)} /></label>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className={lab}>Lugar<input className={inp} value={ap.lugar} onChange={(ev) => setAp('lugar', ev.target.value)} /></label>
            <label className={lab}>Fecha de expedición<input type="date" className={inp} value={ap.fechaExpedicion} onChange={(ev) => setAp('fechaExpedicion', ev.target.value)} /></label>
          </div>
        </section>
        <section className={card + ' space-y-3'}>
          <h2 className="text-lg font-bold text-zinc-900">Actividad gremial</h2>
          <SiNo label="¿Realiza actividad gremial?" value={gr.realizaActividad} onChange={(v) => setG({ ...g, actividadGremial: { ...gr, realizaActividad: v } })} />
          <label className={lab}>Federación / Sindicato / Gremio<input className={inp} value={gr.federacionSindicatoGremio} onChange={(ev) => setG({ ...g, actividadGremial: { ...gr, federacionSindicatoGremio: ev.target.value } })} /></label>
          <label className={lab}>Cargo que ejerce<input className={inp} value={gr.cargoQueEjerce} onChange={(ev) => setG({ ...g, actividadGremial: { ...gr, cargoQueEjerce: ev.target.value } })} /></label>
        </section>
      </div>
    );
  }

  const me = g.antecedentesMedicos;
  const setMe = (k: string, v: string) => setG({ ...g, antecedentesMedicos: { ...me, [k]: v } });
  const pm = g.pesoMedidas;
  const setPm = (k: string, v: string) => setG({ ...g, pesoMedidas: { ...pm, [k]: v } });
  return (
    <div className="space-y-4">
      <section className={card + ' space-y-3'}>
        <h2 className="text-lg font-bold text-zinc-900">Antecedentes médicos</h2>
        <SiNo label="Examen médico previo" value={me.examenMedicoPrevio} onChange={(v) => setMe('examenMedicoPrevio', v)} />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className={lab}>Efectuado por<input className={inp} value={me.efectuadoPor} onChange={(ev) => setMe('efectuadoPor', ev.target.value)} /></label>
          <label className={lab}>Fecha del examen médico<input type="date" className={inp} value={me.fechaExamenMedico} onChange={(ev) => setMe('fechaExamenMedico', ev.target.value)} /></label>
        </div>
        <label className={lab}>Tipo de sangre
          <select className={inp} value={valorSelectTipoSangre(me.tipoSangre)} onChange={(ev) => setMe('tipoSangre', ev.target.value)}>
            <option value="">Elige…</option>
            {OPCIONES_TIPO_SANGRE.map((o) => <option key={o.valor} value={o.valor}>{o.etiqueta}</option>)}
            {!esTipoSangreConocido(me.tipoSangre) ? <option value={me.tipoSangre}>{me.tipoSangre}</option> : null}
          </select>
        </label>
        <label className={lab}>Enfermedades padecidas<textarea className={inp} rows={2} value={me.enfermedadesPadecidas} onChange={(ev) => setMe('enfermedadesPadecidas', ev.target.value)} /></label>
        <label className={lab}>Incapacidades físicas o funcionales<textarea className={inp} rows={2} value={me.incapacidadesFisicasOFuncionales} onChange={(ev) => setMe('incapacidadesFisicasOFuncionales', ev.target.value)} /></label>
      </section>
      <section className={card + ' space-y-3'}>
        <h2 className="text-lg font-bold text-zinc-900">Peso y medidas</h2>
        <div className="grid grid-cols-2 gap-3">
          {([['peso', 'Peso'], ['estatura', 'Estatura'], ['tallaCamisa', 'Talla camisa'], ['tallaPantalon', 'Talla pantalón'], ['tallaBragas', 'Talla bragas'], ['medidaBotas', 'Medida botas']] as const).map(([k, l]) => (
            <label key={k} className={lab}>{l}<input className={inp} value={pm[k]} onChange={(ev) => setPm(k, ev.target.value)} /></label>
          ))}
        </div>
        <label className={lab}>Observaciones<input className={inp} value={pm.observaciones} onChange={(ev) => setPm('observaciones', ev.target.value)} /></label>
      </section>
      <section className={card + ' space-y-3'}>
        <h2 className="text-lg font-bold text-zinc-900">Familiares dependientes</h2>
        {g.familiaresDependientes.map((f, i) => (
          <div key={i} className="space-y-2 rounded-xl bg-zinc-50 p-3">
            <div className="grid grid-cols-2 gap-2">
              <input className={inp} placeholder="Nombre" value={f.nombre} onChange={(ev) => setG({ ...g, familiaresDependientes: g.familiaresDependientes.map((x, j) => (j === i ? { ...x, nombre: ev.target.value } : x)) })} />
              <input className={inp} placeholder="Apellido" value={f.apellido} onChange={(ev) => setG({ ...g, familiaresDependientes: g.familiaresDependientes.map((x, j) => (j === i ? { ...x, apellido: ev.target.value } : x)) })} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <CampoParentesco inputClassName={inp} value={f.parentesco} onChange={(v) => setG({ ...g, familiaresDependientes: g.familiaresDependientes.map((x, j) => (j === i ? { ...x, parentesco: v } : x)) })} />
              <input className={inp} type="date" value={f.fechaNacimiento} onChange={(ev) => setG({ ...g, familiaresDependientes: g.familiaresDependientes.map((x, j) => (j === i ? { ...x, fechaNacimiento: ev.target.value } : x)) })} />
            </div>
            <input className={inp} placeholder="Observaciones" value={f.observaciones} onChange={(ev) => setG({ ...g, familiaresDependientes: g.familiaresDependientes.map((x, j) => (j === i ? { ...x, observaciones: ev.target.value } : x)) })} />
            <button type="button" className="text-xs font-semibold text-rose-600" onClick={() => setG({ ...g, familiaresDependientes: g.familiaresDependientes.filter((_, j) => j !== i) })}>Quitar</button>
          </div>
        ))}
        <button type="button" className="text-sm font-semibold text-sky-700" onClick={() => setG({ ...g, familiaresDependientes: [...g.familiaresDependientes, { nombre: '', apellido: '', parentesco: '', fechaNacimiento: '', noAplica: false, observaciones: '' }] })}>+ Agregar familiar</button>
      </section>
      <section className={card + ' space-y-3'}>
        <h2 className="text-lg font-bold text-zinc-900">Trabajos anteriores</h2>
        {g.trabajosPrevios.map((t, i) => (
          <div key={i} className="space-y-2 rounded-xl bg-zinc-50 p-3">
            <input className={inp} placeholder="Empresa o patrono" value={t.empresaPatrono} onChange={(ev) => setG({ ...g, trabajosPrevios: g.trabajosPrevios.map((x, j) => (j === i ? { ...x, empresaPatrono: ev.target.value } : x)) })} />
            <div className="grid grid-cols-2 gap-2">
              <input className={inp} placeholder="Lugar" value={t.lugar} onChange={(ev) => setG({ ...g, trabajosPrevios: g.trabajosPrevios.map((x, j) => (j === i ? { ...x, lugar: ev.target.value } : x)) })} />
              <input className={inp} placeholder="Oficio o cargo" value={t.oficioOCargo} onChange={(ev) => setG({ ...g, trabajosPrevios: g.trabajosPrevios.map((x, j) => (j === i ? { ...x, oficioOCargo: ev.target.value } : x)) })} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input className={inp} placeholder="Duración" value={t.duracion} onChange={(ev) => setG({ ...g, trabajosPrevios: g.trabajosPrevios.map((x, j) => (j === i ? { ...x, duracion: ev.target.value } : x)) })} />
              <input className={inp} placeholder="Fecha de retiro" value={t.fechaRetiro} onChange={(ev) => setG({ ...g, trabajosPrevios: g.trabajosPrevios.map((x, j) => (j === i ? { ...x, fechaRetiro: ev.target.value } : x)) })} />
            </div>
            <input className={inp} placeholder="Motivo de retiro" value={t.motivoRetiro} onChange={(ev) => setG({ ...g, trabajosPrevios: g.trabajosPrevios.map((x, j) => (j === i ? { ...x, motivoRetiro: ev.target.value } : x)) })} />
            <button type="button" className="text-xs font-semibold text-rose-600" onClick={() => setG({ ...g, trabajosPrevios: g.trabajosPrevios.filter((_, j) => j !== i) })}>Quitar</button>
          </div>
        ))}
        <button type="button" className="text-sm font-semibold text-sky-700" onClick={() => setG({ ...g, trabajosPrevios: [...g.trabajosPrevios, { empresaPatrono: '', lugar: '', oficioOCargo: '', duracion: '', fechaRetiro: '', motivoRetiro: '' }] })}>+ Agregar trabajo</button>
      </section>
      <section className={card + ' space-y-3'}>
        <h2 className="text-lg font-bold text-zinc-900">Foto y documentos (opcional)</h2>
        <Subidas e={e} />
      </section>
    </div>
  );
}
