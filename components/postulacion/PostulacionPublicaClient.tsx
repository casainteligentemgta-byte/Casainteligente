'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CamposPlantilla, HojaObreroGaceta, gacetaInicial, type Campo, type GacetaForm } from './FormatosHojaVida';
import { SelfieYConsentimiento } from './SelfieYConsentimiento';
import { HojaEmpleado, TestColores, empleadoInicial, type EmpleadoForm, type ItemColoresPublico, type RespColores } from './EmpleadoYColores';

type Grupo = 'obra' | 'tecnico' | 'oficina';
type Cargo = { codigo: string; nombre: string; grupo: Grupo; nivel: number | null };
type Pregunta = { id: string; categoria: 'tecnica' | 'seguridad' | 'actitud'; enunciado: string; opciones: string[] };
type Archivo = { tipo: string; path: string; nombre: string; mime: string };

const GRUPOS: Array<{ g: Grupo; label: string }> = [
  { g: 'obra', label: 'Obreros de construcción' },
  { g: 'tecnico', label: 'Técnicos (domótica, electricidad, seguridad, redes)' },
  { g: 'oficina', label: 'Personal de oficina' },
];
const CAT_LABEL = { tecnica: 'Técnica', seguridad: 'Seguridad laboral', actitud: 'Actitud' } as const;
const NIVELES = ['Ninguno', 'Primaria', 'Bachillerato', 'Técnico medio', 'TSU', 'Universitario', 'Postgrado'];

const inp =
  'mt-1 block w-full min-h-[2.75rem] rounded-xl border border-zinc-300 bg-white px-3 py-2 text-base text-zinc-900 outline-none focus:border-sky-500';
const lab = 'block text-sm font-semibold text-zinc-700';
const card = 'rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm';
const btnP = 'inline-flex min-h-[3rem] w-full items-center justify-center rounded-xl bg-sky-600 px-4 text-base font-bold text-white disabled:opacity-50';
const btnS = 'inline-flex min-h-[3rem] w-full items-center justify-center rounded-xl border border-zinc-300 bg-white px-4 text-base font-semibold text-zinc-700';

type Exp = { empresa: string; cargo: string; desde: string; hasta: string; descripcion: string };
type Ref = { nombre: string; relacion: string; telefono: string };
type For = { nivel: string; institucion: string; titulo: string; anio: string };

const PASOS = ['Cargo', 'Datos personales', 'Formación y experiencia', 'Referencias y documentos', 'Test del oficio', 'Test de los 4 colores'];
const PASOS_GACETA = ['Cargo', 'Datos personales', 'Instrucción y antecedentes', 'Salud, familia y trabajos', 'Test del oficio', 'Test de los 4 colores'];
const PASOS_PLANTILLA = ['Cargo', 'Hoja de vida', 'Test del oficio', 'Test de los 4 colores'];
const TIPO_LABEL: Record<string, string> = { obrero: 'Obreros', obrero_confianza: 'Obreros de confianza', empleado: 'Empleados', tecnico: 'Técnicos', oficina: 'Personal de oficina' };

export default function PostulacionPublicaClient({ token }: { token: string }) {
  const [cargando, setCargando] = useState(true);
  const [errorEnlace, setErrorEnlace] = useState<string | null>(null);
  const [cargos, setCargos] = useState<Cargo[]>([]);
  const [cargoFijo, setCargoFijo] = useState<Cargo | null>(null);
  const [cargo, setCargo] = useState('');
  const [preguntas, setPreguntas] = useState<Pregunta[] | null>(null);
  const [paso, setPaso] = useState(0);
  const [errores, setErrores] = useState<string[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [listo, setListo] = useState(false);
  const inicio = useRef(Date.now());

  const [dp, setDp] = useState({ nombres: '', apellidos: '', cedula: '', fechaNacimiento: '', estadoCivil: '', nacionalidad: 'Venezolana', direccion: '' });
  const [ct, setCt] = useState({ telefono: '', email: '', emergenciaNombre: '', emergenciaTelefono: '' });
  const [formacion, setFormacion] = useState<For[]>([{ nivel: '', institucion: '', titulo: '', anio: '' }]);
  const [cursos, setCursos] = useState('');
  const [experiencia, setExperiencia] = useState<Exp[]>([{ empresa: '', cargo: '', desde: '', hasta: '', descripcion: '' }]);
  const [referencias, setReferencias] = useState<Ref[]>([{ nombre: '', relacion: '', telefono: '' }]);
  const [habilidades, setHabilidades] = useState('');
  const [disponibilidad, setDisponibilidad] = useState('');
  const [archivos, setArchivos] = useState<Archivo[]>([]);
  const [subiendo, setSubiendo] = useState<string | null>(null);
  const [respuestas, setRespuestas] = useState<Record<string, number>>({});
  const [cedulaMsg, setCedulaMsg] = useState<string | null>(null);
  const [trampa, setTrampa] = useState('');
  const [enlaceInfo, setEnlaceInfo] = useState<{ tipo: string; tipo_personal: string | null; entidad_nombre: string | null; obra_nombre?: string | null } | null>(null);
  const [empleado, setEmpleado] = useState<EmpleadoForm>(() => empleadoInicial());
  const [itemsColores, setItemsColores] = useState<ItemColoresPublico[]>([]);
  const [colores, setColores] = useState<RespColores>({});
  const [selfie, setSelfie] = useState<{ path: string; nombre: string } | null>(null);
  const [consentimiento, setConsentimiento] = useState(false);
  const [plantillas, setPlantillas] = useState<{ tecnico: Campo[]; oficina: Campo[] } | null>(null);
  const [gaceta, setGaceta] = useState<GacetaForm>(() => gacetaInicial());
  const [propios, setPropios] = useState<Record<string, string>>({});

  useEffect(() => {
    (async () => {
      try {
        const r = await fetch(`/api/postulacion/${encodeURIComponent(token)}`, { cache: 'no-store' });
        const j = await r.json();
        if (!r.ok) {
          setErrorEnlace(j.error ?? 'Este enlace no es válido.');
          return;
        }
        setCargos(j.cargos ?? []);
        setEnlaceInfo(j.enlace ?? null);
        setPlantillas(j.plantillas ?? null);
        setItemsColores(j.colores ?? []);
        if (j.cargo_fijo) {
          setCargoFijo(j.cargo_fijo);
          setCargo(j.cargo_fijo.codigo);
          setPreguntas(j.preguntas ?? []);
        }
      } catch {
        setErrorEnlace('No hay conexión. Revisa tu internet e intenta de nuevo.');
      } finally {
        setCargando(false);
      }
    })();
  }, [token]);

  const cargoSel = useMemo(
    () => cargoFijo ?? cargos.find((c) => c.codigo === cargo) ?? null,
    [cargoFijo, cargos, cargo],
  );

  const grupoSel = cargoSel?.grupo ?? null;
  const formato: 'estandar' | 'gaceta' | 'plantilla' | 'empleado' =
    enlaceInfo?.tipo_personal === 'empleado' && grupoSel ? 'empleado'
      : grupoSel === 'obra' ? 'gaceta' : grupoSel === 'tecnico' || grupoSel === 'oficina' ? (plantillas ? 'plantilla' : 'estandar') : 'estandar';
  const camposPlantilla: Campo[] = grupoSel === 'oficina' ? plantillas?.oficina ?? [] : plantillas?.tecnico ?? [];
  const pasos = formato === 'gaceta' ? PASOS_GACETA : formato === 'plantilla' ? PASOS_PLANTILLA : PASOS;
  const ultimoDatos = formato === 'plantilla' ? 1 : 3;
  const pasoColores = pasos.length - 1;
  const pasoTest = pasos.length - 2;
  const tipoFijo = enlaceInfo?.tipo_personal ?? null;

  const cargarPreguntas = useCallback(async () => {
    if (!cargo) return;
    const r = await fetch(`/api/postulacion/${encodeURIComponent(token)}?cargo=${encodeURIComponent(cargo)}`, { cache: 'no-store' });
    const j = await r.json();
    setPreguntas(r.ok ? (j.preguntas ?? []) : []);
    setRespuestas({});
  }, [cargo, token]);

  const verificarCedula = async () => {
    setCedulaMsg(null);
    const ced = formato === 'gaceta' ? gaceta.datosPersonales.cedulaIdentidad : formato === 'empleado' ? empleado.datosPersonales.cedulaIdentidad : dp.cedula;
    if (!ced.trim()) return;
    try {
      const r = await fetch(
        `/api/postulacion/${encodeURIComponent(token)}/cedula?cedula=${encodeURIComponent(ced)}&cargo=${encodeURIComponent(cargo)}`,
      );
      const j = await r.json();
      if (!r.ok) return;
      if (!j.valida) setCedulaMsg('Revisa la cédula: usa V o E y el número.');
      else if (j.ya_postulado) setCedulaMsg('Ya hay una postulación con esta cédula para este cargo.');
      else {
        setDp((d) => ({ ...d, cedula: j.cedula }));
        setGaceta((g) => ({ ...g, datosPersonales: { ...g.datosPersonales, cedulaIdentidad: j.cedula } }));
        setEmpleado((h) => ({ ...h, datosPersonales: { ...h.datosPersonales, cedulaIdentidad: j.cedula } }));
        setCedulaMsg('ok');
      }
    } catch {
      /* sin conexión: se valida al enviar */
    }
  };

  const subir = async (tipo: string, file: File | undefined) => {
    if (!file) return;
    setSubiendo(tipo);
    setErrores([]);
    try {
      const fd = new FormData();
      fd.append('archivo', file);
      fd.append('tipo', tipo);
      const r = await fetch(`/api/postulacion/${encodeURIComponent(token)}/archivo`, { method: 'POST', body: fd });
      const j = await r.json();
      if (!r.ok) {
        setErrores([j.error ?? 'No se pudo subir el archivo.']);
        return;
      }
      setArchivos((a) => [...a.filter((x) => x.tipo !== tipo), j.archivo]);
    } catch {
      setErrores(['No se pudo subir el archivo. Revisa tu conexión.']);
    } finally {
      setSubiendo(null);
    }
  };

  const validarPaso = (p: number): string[] => {
    const e: string[] = [];
    if (p === 0 && !cargo) e.push('Elige el cargo al que aspiras.');
    if (p === 1 && formato === 'empleado') {
      const d = empleado.datosPersonales;
      if ((d.primerNombre ?? '').trim().length < 2) e.push('Escribe tu primer nombre.');
      if ((d.primerApellido ?? '').trim().length < 2) e.push('Escribe tu primer apellido.');
      if ((d.cedulaIdentidad ?? '').replace(/\D/g, '').length < 5) e.push('Escribe tu cédula.');
      if ((d.celular ?? '').replace(/\D/g, '').length < 10) e.push('Escribe un celular válido con código de área.');
      if (d.correoElectronico && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.correoElectronico)) e.push('El correo electrónico no es válido.');
      return e;
    }
    if (p === 1 && formato === 'gaceta') {
      const d = gaceta.datosPersonales;
      if ((d.primerNombre ?? '').trim().length < 2) e.push('Escribe tu primer nombre.');
      if ((d.primerApellido ?? '').trim().length < 2) e.push('Escribe tu primer apellido.');
      if ((d.cedulaIdentidad ?? '').replace(/\D/g, '').length < 5) e.push('Escribe tu cédula.');
      if ((d.celular ?? '').replace(/\D/g, '').length < 10) e.push('Escribe un celular válido con código de área.');
      if (d.correoElectronico && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.correoElectronico)) e.push('El correo electrónico no es válido.');
      return e;
    }
    if (p === 1 && formato === 'plantilla') {
      if (dp.nombres.trim().length < 2) e.push('Escribe tus nombres.');
      if (dp.apellidos.trim().length < 2) e.push('Escribe tus apellidos.');
      if (dp.cedula.replace(/\D/g, '').length < 5) e.push('Escribe tu cédula.');
      if (ct.telefono.replace(/\D/g, '').length < 10) e.push('Escribe un teléfono válido con código de área.');
      if (ct.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ct.email)) e.push('El correo electrónico no es válido.');
      for (const c of camposPlantilla) {
        if (!c.requerido || c.nucleo) continue;
        if (!c.base && c.tipo === 'archivo') {
          if (!archivos.some((a) => a.tipo === 'campo_' + c.clave)) e.push('Adjunta «' + c.etiqueta + '».');
        } else if (!c.base && !(propios[c.clave] ?? '').trim()) e.push('Completa «' + c.etiqueta + '».');
      }
      return e;
    }
    if (p === 1) {
      if (dp.nombres.trim().length < 2) e.push('Escribe tus nombres.');
      if (dp.apellidos.trim().length < 2) e.push('Escribe tus apellidos.');
      if (dp.cedula.replace(/\D/g, '').length < 5) e.push('Escribe tu cédula.');
      if (ct.telefono.replace(/\D/g, '').length < 10) e.push('Escribe un teléfono válido con código de área.');
      if (ct.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ct.email)) e.push('El correo electrónico no es válido.');
    }
    return e;
  };

  const siguiente = async () => {
    const e = validarPaso(paso);
    setErrores(e);
    if (e.length) return;
    if (paso === ultimoDatos) await cargarPreguntas();
    if (paso === 0 && !cargoFijo) setPreguntas(null);
    if (paso === ultimoDatos) setPaso(pasoTest);
    else setPaso((x) => Math.min(pasoTest, x + 1));
    window.scrollTo({ top: 0 });
  };

  const irAColores = () => {
    const faltan = (preguntas ?? []).filter((p) => respuestas[p.id] == null).length;
    if (faltan) {
      setErrores([`Te faltan ${faltan} pregunta${faltan === 1 ? '' : 's'} del test por responder.`]);
      return;
    }
    setErrores([]);
    setPaso(pasoColores);
    window.scrollTo({ top: 0 });
  };

  const enviar = async () => {
    const faltan = (preguntas ?? []).filter((p) => respuestas[p.id] == null).length;
    if (faltan) {
      setErrores([`Te faltan ${faltan} pregunta${faltan === 1 ? '' : 's'} del test por responder.`]);
      setPaso(pasoTest);
      return;
    }
    const faltanC = itemsColores.filter((it) => {
      const r = colores[it.id];
      return !r || r.mas == null || r.menos == null;
    }).length;
    if ((formato === 'gaceta' || formato === 'empleado') && !selfie) {
      setErrores(['Tómate la selfie con la cámara: es obligatoria.']);
      return;
    }
    if ((formato === 'gaceta' || formato === 'empleado') && !consentimiento) {
      setErrores(['Debes autorizar el uso de tu imagen facial para el control de asistencia.']);
      return;
    }
    if (faltanC) {
      setErrores(['Te faltan ' + faltanC + ' grupo' + (faltanC === 1 ? '' : 's') + ' del test de los 4 colores: marca la frase que más y la que menos se parece a ti.']);
      return;
    }
    setEnviando(true);
    setErrores([]);
    try {
      const r = await fetch(`/api/postulacion/${encodeURIComponent(token)}/enviar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cargo_codigo: cargo,
          hoja_vida: {
            datosPersonales: dp,
            contacto: ct,
            formacion,
            cursos,
            experiencia,
            referencias,
            habilidades,
            disponibilidad,
          },
          respuestas,
          archivos: selfie ? [...archivos.filter((a) => a.tipo !== 'selfie'), { tipo: 'selfie', path: selfie.path, nombre: selfie.nombre, mime: 'image/jpeg' }] : archivos,
          consentimiento_biometrico: consentimiento,
          ...(formato === 'gaceta' ? { gaceta } : {}),
          ...(formato === 'empleado' ? { empleado } : {}),
          colores,
          ...(formato === 'plantilla' ? { respuestas_plantilla: propios } : {}),
          sitio_web: trampa,
          inicio_ms: inicio.current,
        }),
      });
      const j = await r.json();
      if (!r.ok) {
        setErrores(j.errores?.length ? j.errores : [j.error ?? 'No se pudo enviar.']);
        return;
      }
      setListo(true);
      window.scrollTo({ top: 0 });
    } catch {
      setErrores(['No hay conexión. Intenta enviar de nuevo.']);
    } finally {
      setEnviando(false);
    }
  };

  const estadoBase = {
    dp, setDp, ct, setCt, formacion, setFormacion, cursos, setCursos, experiencia, setExperiencia,
    referencias, setReferencias, habilidades, setHabilidades, disponibilidad, setDisponibilidad,
    cedulaMsg, verificarCedula: () => void verificarCedula(), archivos, subiendo, subir: (t: string, f: File | undefined) => void subir(t, f),
  };
  const subtitulo = enlaceInfo?.entidad_nombre
    ? enlaceInfo.entidad_nombre + (enlaceInfo.obra_nombre ? ' · ' + enlaceInfo.obra_nombre : '') + (tipoFijo ? ' · ' + (TIPO_LABEL[tipoFijo] ?? '') : '')
    : enlaceInfo?.obra_nombre ?? null;

  if (cargando) return <Marco subtitulo={subtitulo}><p className="p-6 text-center text-zinc-600">Cargando…</p></Marco>;
  if (errorEnlace) return <Marco subtitulo={subtitulo}><div className={card}><p className="text-center text-rose-700">{errorEnlace}</p></div></Marco>;
  if (listo)
    return (
      <Marco subtitulo={subtitulo}>
        <div className={card + ' text-center'}>
          <p className="text-4xl">✅</p>
          <h2 className="mt-2 text-xl font-bold text-zinc-900">¡Gracias, {formato === 'gaceta' ? gaceta.datosPersonales.primerNombre : formato === 'empleado' ? empleado.datosPersonales.primerNombre : dp.nombres}!</h2>
          <p className="mt-2 text-zinc-600">Recibimos tu hoja de vida, tu test del oficio y el test de los 4 colores{cargoSel ? ` para ${cargoSel.nombre}` : ''}. Recursos Humanos revisará tu postulación y te contactará.</p>
        </div>
      </Marco>
    );

  return (
    <Marco subtitulo={subtitulo}>
      <div className="mb-4">
        <div className="flex justify-between text-xs font-semibold text-zinc-500">
          <span>Paso {paso + 1} de {pasos.length}</span>
          <span>{pasos[paso]}</span>
        </div>
        <div className="mt-1 h-2 overflow-hidden rounded-full bg-zinc-200">
          <div className="h-full bg-sky-600 transition-all" style={{ width: `${((paso + 1) / pasos.length) * 100}%` }} />
        </div>
      </div>

      {/* Campo trampa anti-spam */}
      <input type="text" name="sitio_web" value={trampa} onChange={(e) => setTrampa(e.target.value)} tabIndex={-1} autoComplete="off" aria-hidden className="hidden" />

      {paso === 0 && (
        <section className={card + ' space-y-3'}>
          <h2 className="text-lg font-bold text-zinc-900">¿A qué cargo aspiras?</h2>
          {cargoFijo ? (
            <p className="rounded-xl bg-sky-50 p-3 text-base font-semibold text-sky-800">{cargoFijo.codigo} · {cargoFijo.nombre}</p>
          ) : (
            GRUPOS.map(({ g, label }) => {
              const lista = cargos.filter((c) => c.grupo === g);
              if (!lista.length) return null;
              return (
                <label key={g} className={lab}>
                  {label}
                  <select className={inp} value={lista.some((c) => c.codigo === cargo) ? cargo : ''} onChange={(e) => setCargo(e.target.value)}>
                    <option value="">— Elegir —</option>
                    {lista.map((c) => (
                      <option key={c.codigo} value={c.codigo}>{c.codigo} · {c.nombre}</option>
                    ))}
                  </select>
                </label>
              );
            })
          )}
          <p className="text-sm text-zinc-500">Al final harás un test corto de conocimientos, seguridad laboral y responsabilidad, de acuerdo con este cargo.</p>
        </section>
      )}

      {paso === 1 && formato === 'empleado' ? <HojaEmpleado paso={1} h={empleado} setH={setEmpleado} e={estadoBase} /> : null}
      {paso === 1 && formato === 'gaceta' ? <HojaObreroGaceta paso={1} g={gaceta} setG={setGaceta} e={estadoBase} /> : null}
      {paso === 1 && formato === 'plantilla' ? (
        <CamposPlantilla campos={camposPlantilla} e={estadoBase} propios={propios} setPropio={(k, v) => setPropios((p) => ({ ...p, [k]: v }))} />
      ) : null}
      {paso === 1 && formato === 'estandar' && (
        <section className={card + ' space-y-3'}>
          <h2 className="text-lg font-bold text-zinc-900">Datos personales y contacto</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className={lab}>Nombres *<input className={inp} value={dp.nombres} onChange={(e) => setDp({ ...dp, nombres: e.target.value })} autoComplete="given-name" /></label>
            <label className={lab}>Apellidos *<input className={inp} value={dp.apellidos} onChange={(e) => setDp({ ...dp, apellidos: e.target.value })} autoComplete="family-name" /></label>
          </div>
          <label className={lab}>Cédula de identidad *
            <input className={inp} value={dp.cedula} onChange={(e) => { setDp({ ...dp, cedula: e.target.value }); setCedulaMsg(null); }} onBlur={() => void verificarCedula()} placeholder="V-12345678" inputMode="text" />
          </label>
          {cedulaMsg === 'ok' ? <p className="text-sm text-emerald-700">Cédula válida.</p> : cedulaMsg ? <p className="text-sm text-amber-700">{cedulaMsg}</p> : null}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className={lab}>Fecha de nacimiento<input type="date" className={inp} value={dp.fechaNacimiento} onChange={(e) => setDp({ ...dp, fechaNacimiento: e.target.value })} /></label>
            <label className={lab}>Estado civil
              <select className={inp} value={dp.estadoCivil} onChange={(e) => setDp({ ...dp, estadoCivil: e.target.value })}>
                <option value="">—</option>
                {['Soltero(a)', 'Casado(a)', 'Unión estable', 'Divorciado(a)', 'Viudo(a)'].map((x) => <option key={x}>{x}</option>)}
              </select>
            </label>
          </div>
          <label className={lab}>Nacionalidad<input className={inp} value={dp.nacionalidad} onChange={(e) => setDp({ ...dp, nacionalidad: e.target.value })} /></label>
          <label className={lab}>Dirección de habitación<textarea className={inp} rows={2} value={dp.direccion} onChange={(e) => setDp({ ...dp, direccion: e.target.value })} /></label>
          <label className={lab}>Teléfono / WhatsApp *<input className={inp} type="tel" value={ct.telefono} onChange={(e) => setCt({ ...ct, telefono: e.target.value })} placeholder="0414-1234567" autoComplete="tel" /></label>
          <label className={lab}>Correo electrónico<input className={inp} type="email" value={ct.email} onChange={(e) => setCt({ ...ct, email: e.target.value })} autoComplete="email" /></label>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className={lab}>Contacto de emergencia (nombre)<input className={inp} value={ct.emergenciaNombre} onChange={(e) => setCt({ ...ct, emergenciaNombre: e.target.value })} /></label>
            <label className={lab}>Teléfono de emergencia<input className={inp} type="tel" value={ct.emergenciaTelefono} onChange={(e) => setCt({ ...ct, emergenciaTelefono: e.target.value })} /></label>
          </div>
        </section>
      )}

      {paso === 2 && formato === 'empleado' ? <HojaEmpleado paso={2} h={empleado} setH={setEmpleado} e={estadoBase} /> : null}
      {paso === 2 && formato === 'gaceta' ? <HojaObreroGaceta paso={2} g={gaceta} setG={setGaceta} e={estadoBase} /> : null}
      {paso === 2 && formato === 'estandar' && (
        <div className="space-y-4">
          <section className={card + ' space-y-3'}>
            <h2 className="text-lg font-bold text-zinc-900">Formación</h2>
            {formacion.map((f, i) => (
              <div key={i} className="space-y-2 rounded-xl bg-zinc-50 p-3">
                <select className={inp} value={f.nivel} onChange={(e) => setFormacion(formacion.map((x, j) => (j === i ? { ...x, nivel: e.target.value } : x)))}>
                  <option value="">Nivel de instrucción</option>
                  {NIVELES.map((n) => <option key={n}>{n}</option>)}
                </select>
                <input className={inp} placeholder="Institución" value={f.institucion} onChange={(e) => setFormacion(formacion.map((x, j) => (j === i ? { ...x, institucion: e.target.value } : x)))} />
                <div className="grid grid-cols-3 gap-2">
                  <input className={inp + ' col-span-2'} placeholder="Título u oficio" value={f.titulo} onChange={(e) => setFormacion(formacion.map((x, j) => (j === i ? { ...x, titulo: e.target.value } : x)))} />
                  <input className={inp} placeholder="Año" inputMode="numeric" value={f.anio} onChange={(e) => setFormacion(formacion.map((x, j) => (j === i ? { ...x, anio: e.target.value } : x)))} />
                </div>
              </div>
            ))}
            <button type="button" className="text-sm font-semibold text-sky-700" onClick={() => setFormacion([...formacion, { nivel: '', institucion: '', titulo: '', anio: '' }])}>+ Agregar estudio</button>
            <label className={lab}>Cursos y certificaciones<textarea className={inp} rows={2} value={cursos} onChange={(e) => setCursos(e.target.value)} placeholder="Ej.: curso de seguridad industrial, INCES…" /></label>
          </section>

          <section className={card + ' space-y-3'}>
            <h2 className="text-lg font-bold text-zinc-900">Experiencia laboral</h2>
            {experiencia.map((x, i) => (
              <div key={i} className="space-y-2 rounded-xl bg-zinc-50 p-3">
                <input className={inp} placeholder="Empresa" value={x.empresa} onChange={(e) => setExperiencia(experiencia.map((y, j) => (j === i ? { ...y, empresa: e.target.value } : y)))} />
                <input className={inp} placeholder="Cargo u oficio" value={x.cargo} onChange={(e) => setExperiencia(experiencia.map((y, j) => (j === i ? { ...y, cargo: e.target.value } : y)))} />
                <div className="grid grid-cols-2 gap-2">
                  <input className={inp} placeholder="Desde (año)" value={x.desde} onChange={(e) => setExperiencia(experiencia.map((y, j) => (j === i ? { ...y, desde: e.target.value } : y)))} />
                  <input className={inp} placeholder="Hasta (año)" value={x.hasta} onChange={(e) => setExperiencia(experiencia.map((y, j) => (j === i ? { ...y, hasta: e.target.value } : y)))} />
                </div>
                <textarea className={inp} rows={2} placeholder="¿Qué hacías?" value={x.descripcion} onChange={(e) => setExperiencia(experiencia.map((y, j) => (j === i ? { ...y, descripcion: e.target.value } : y)))} />
              </div>
            ))}
            <button type="button" className="text-sm font-semibold text-sky-700" onClick={() => setExperiencia([...experiencia, { empresa: '', cargo: '', desde: '', hasta: '', descripcion: '' }])}>+ Agregar experiencia</button>
            <label className={lab}>Habilidades<textarea className={inp} rows={2} value={habilidades} onChange={(e) => setHabilidades(e.target.value)} /></label>
          </section>
        </div>
      )}

      {paso === 3 && formato === 'empleado' ? <HojaEmpleado paso={3} h={empleado} setH={setEmpleado} e={estadoBase} /> : null}
      {paso === 3 && formato === 'gaceta' ? <HojaObreroGaceta paso={3} g={gaceta} setG={setGaceta} e={estadoBase} /> : null}
      {paso === 3 && formato === 'estandar' && (
        <div className="space-y-4">
          <section className={card + ' space-y-3'}>
            <h2 className="text-lg font-bold text-zinc-900">Referencias</h2>
            {referencias.map((r, i) => (
              <div key={i} className="space-y-2 rounded-xl bg-zinc-50 p-3">
                <input className={inp} placeholder="Nombre" value={r.nombre} onChange={(e) => setReferencias(referencias.map((y, j) => (j === i ? { ...y, nombre: e.target.value } : y)))} />
                <input className={inp} placeholder="Relación (jefe anterior, compañero…)" value={r.relacion} onChange={(e) => setReferencias(referencias.map((y, j) => (j === i ? { ...y, relacion: e.target.value } : y)))} />
                <input className={inp} type="tel" placeholder="Teléfono" value={r.telefono} onChange={(e) => setReferencias(referencias.map((y, j) => (j === i ? { ...y, telefono: e.target.value } : y)))} />
              </div>
            ))}
            <button type="button" className="text-sm font-semibold text-sky-700" onClick={() => setReferencias([...referencias, { nombre: '', relacion: '', telefono: '' }])}>+ Agregar referencia</button>
            <label className={lab}>Disponibilidad
              <select className={inp} value={disponibilidad} onChange={(e) => setDisponibilidad(e.target.value)}>
                <option value="">—</option>
                {['Inmediata', 'En una semana', 'En 15 días', 'En un mes'].map((x) => <option key={x}>{x}</option>)}
              </select>
            </label>
          </section>
          <section className={card + ' space-y-3'}>
            <h2 className="text-lg font-bold text-zinc-900">Foto y documentos (opcional)</h2>
            {([['foto', 'Foto tipo carnet', 'image/*'], ['cedula', 'Foto de la cédula', 'image/*'], ['cv', 'Currículum (PDF o imagen)', 'image/*,application/pdf']] as const).map(([tipo, label, accept]) => {
              const a = archivos.find((x) => x.tipo === tipo);
              return (
                <label key={tipo} className={lab}>
                  {label}
                  <input type="file" accept={accept} className="mt-1 block w-full text-sm" onChange={(e) => void subir(tipo, e.target.files?.[0])} />
                  {subiendo === tipo ? <span className="text-xs text-zinc-500">Subiendo…</span> : a ? <span className="text-xs text-emerald-700">✓ {a.nombre || 'Archivo cargado'}</span> : null}
                </label>
              );
            })}
          </section>
        </div>
      )}

      {paso === pasoTest && (
        <section className="space-y-3">
          <div className={card}>
            <h2 className="text-lg font-bold text-zinc-900">Test: {cargoSel?.nombre ?? ''}</h2>
            <p className="text-sm text-zinc-600">Marca una sola respuesta en cada pregunta.</p>
          </div>
          {preguntas === null ? <p className="text-center text-zinc-600">Cargando test…</p> : null}
          {preguntas && preguntas.length === 0 ? <div className={card}><p className="text-zinc-600">Este cargo no tiene test. Puedes enviar tu hoja de vida.</p></div> : null}
          {(preguntas ?? []).map((p, i) => (
            <div key={p.id} className={card}>
              <p className="text-xs font-semibold uppercase tracking-wide text-sky-700">{i + 1}. {CAT_LABEL[p.categoria]}</p>
              <p className="mt-1 text-base font-semibold text-zinc-900">{p.enunciado}</p>
              <div className="mt-2 space-y-2">
                {p.opciones.map((o, k) => (
                  <label key={k} className={`flex min-h-[2.75rem] cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 text-base ${respuestas[p.id] === k ? 'border-sky-500 bg-sky-50 text-sky-900' : 'border-zinc-200 text-zinc-800'}`}>
                    <input type="radio" name={p.id} checked={respuestas[p.id] === k} onChange={() => setRespuestas({ ...respuestas, [p.id]: k })} className="h-5 w-5" />
                    <span>{o}</span>
                  </label>
                ))}
              </div>
            </div>
          ))}
        </section>
      )}

      {paso === pasoColores ? <TestColores items={itemsColores} resp={colores} setResp={setColores} /> : null}
      {paso === pasoColores && (formato === 'gaceta' || formato === 'empleado') ? (
        <div className="mt-4">
          <SelfieYConsentimiento token={token} selfie={selfie} setSelfie={setSelfie} consentimiento={consentimiento} setConsentimiento={setConsentimiento} />
        </div>
      ) : null}

      {errores.length ? (
        <ul className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
          {errores.map((e) => <li key={e}>• {e}</li>)}
        </ul>
      ) : null}

      <div className="mt-4 grid grid-cols-2 gap-3">
        {paso > 0 ? <button type="button" className={btnS} onClick={() => { setErrores([]); setPaso(paso === pasoTest ? ultimoDatos : paso - 1); window.scrollTo({ top: 0 }); }}>Atrás</button> : <span />}
        {paso < pasoTest ? (
          <button type="button" className={btnP} onClick={() => void siguiente()} disabled={!!subiendo}>Siguiente</button>
        ) : paso === pasoTest ? (
          <button type="button" className={btnP} onClick={irAColores} disabled={preguntas === null}>Siguiente</button>
        ) : (
          <button type="button" className={btnP} onClick={() => void enviar()} disabled={enviando || preguntas === null}>{enviando ? 'Enviando…' : 'Enviar postulación'}</button>
        )}
      </div>
    </Marco>
  );
}

function Marco({ children, subtitulo }: { children: React.ReactNode; subtitulo?: string | null }) {
  return (
    <div className="registro-campos min-h-screen bg-zinc-100 pb-16 text-zinc-900">
      <header className="bg-sky-700 px-4 py-5 text-white">
        <div className="mx-auto max-w-xl">
          <p className="text-xs font-semibold uppercase tracking-wider text-sky-100">{subtitulo || 'Casa Inteligente C.A.'}</p>
          <h1 className="text-2xl font-bold">Hoja de vida y test</h1>
        </div>
      </header>
      <main className="mx-auto max-w-xl px-4 pt-4">{children}</main>
    </div>
  );
}
