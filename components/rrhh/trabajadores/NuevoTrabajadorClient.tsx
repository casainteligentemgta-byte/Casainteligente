'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, CheckCircle2, Loader2, Save, Upload, UserPlus } from 'lucide-react';
import SelectorCargoBuscable, { type CargoOpcion } from '@/components/rrhh/trabajadores/SelectorCargoBuscable';
import { apiUrl } from '@/lib/http/apiUrl';
import { hrefFichaTrabajador } from '@/lib/rrhh/hrefTrabajadores';

type Ent = { id: string; nombre: string };
type Proy = { id: string; nombre: string; entidad_id?: string | null };
type Catalogos = {
  entidades: Ent[];
  proyectos: Proy[];
  cargos: CargoOpcion[];
  tabulador_vigencia: string | null;
  salario_minimo_mensual_ves: number;
};

type Tipo = 'obrero' | 'oficina';

const input =
  'mt-1 h-12 w-full rounded-xl border border-white/10 bg-black/40 px-3 text-base text-zinc-100 placeholder:text-zinc-600 sm:text-sm';
const label = 'block text-[10px] font-bold uppercase tracking-wide text-zinc-400';
const seccion = 'rounded-2xl border border-white/10 bg-zinc-900/40 p-4';

function hoyIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function fmtBs(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '—';
  return n.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export default function NuevoTrabajadorClient() {
  const router = useRouter();
  const [cat, setCat] = useState<Catalogos | null>(null);
  const [errorCat, setErrorCat] = useState<string | null>(null);

  const [tipo, setTipo] = useState<Tipo>('obrero');
  const [nombres, setNombres] = useState('');
  const [apellidos, setApellidos] = useState('');
  const [letraCedula, setLetraCedula] = useState<'V' | 'E'>('V');
  const [numCedula, setNumCedula] = useState('');
  const [fechaNacimiento, setFechaNacimiento] = useState('');
  const [telefono, setTelefono] = useState('');
  const [direccion, setDireccion] = useState('');
  const [emergNombre, setEmergNombre] = useState('');
  const [emergTelefono, setEmergTelefono] = useState('');
  const [banco, setBanco] = useState('');
  const [tipoCuenta, setTipoCuenta] = useState('');
  const [numeroCuenta, setNumeroCuenta] = useState('');
  const [pagoMovil, setPagoMovil] = useState('');

  const [entidadId, setEntidadId] = useState('');
  const [proyectoId, setProyectoId] = useState('');
  const [cargoCodigo, setCargoCodigo] = useState('');
  const [cargoOficina, setCargoOficina] = useState('');
  const [salarioMensual, setSalarioMensual] = useState('');
  const [moneda, setMoneda] = useState<'VES' | 'USD'>('VES');
  const [fechaIngreso, setFechaIngreso] = useState(hoyIso());
  const [modalidad, setModalidad] = useState<'paquete' | 'convencion' | 'ley'>('paquete');
  const [frecuencia, setFrecuencia] = useState<'semanal' | 'quincenal' | 'mensual'>('semanal');

  const [guardando, setGuardando] = useState(false);
  const [errores, setErrores] = useState<string[]>([]);
  const [dupInfo, setDupInfo] = useState<{ id: string; nombre: string } | null>(null);
  const [creado, setCreado] = useState<{ id: string; nombre: string } | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const r = await fetch(apiUrl('/api/rrhh/trabajadores/registro'), { credentials: 'include', cache: 'no-store' });
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || 'No se cargaron los catálogos');
        setCat(j as Catalogos);
        const ents = (j.entidades ?? []) as Ent[];
        const dima = ents.find((e) => /dimaquinas/i.test(e.nombre));
        if (dima) setEntidadId(dima.id);
      } catch (e) {
        setErrorCat(e instanceof Error ? e.message : 'Error');
      }
    })();
  }, []);

  const cambiarTipo = (t: Tipo) => {
    setTipo(t);
    if (t === 'oficina') {
      setModalidad('ley');
      setFrecuencia('quincenal');
    } else {
      setModalidad('paquete');
      setFrecuencia('semanal');
    }
  };

  const cargoSel = useMemo(() => cat?.cargos.find((c) => c.codigo === cargoCodigo) ?? null, [cat, cargoCodigo]);
  const obrasFiltradas = useMemo(() => {
    const todas = cat?.proyectos ?? [];
    if (!entidadId) return todas;
    const propias = todas.filter((p) => !p.entidad_id || p.entidad_id === entidadId);
    return propias.length ? propias : todas;
  }, [cat, entidadId]);

  const cedula = `${letraCedula}-${numCedula.replace(/\D/g, '')}`;
  const nombreCompleto = `${nombres.trim()} ${apellidos.trim()}`.replace(/\s+/g, ' ').trim();

  // Aviso en vivo de cédula duplicada.
  useEffect(() => {
    const n = numCedula.replace(/\D/g, '');
    setDupInfo(null);
    if (n.length < 5) return;
    const t = setTimeout(async () => {
      try {
        const r = await fetch(apiUrl('/api/rrhh/trabajadores/registro?verificar=1'), {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ nombre: nombreCompleto || 'Verificación', cedula }),
        });
        const j = await r.json();
        if (r.ok && j.duplicado) setDupInfo(j.duplicado);
      } catch {
        /* sin conexión: se valida al guardar */
      }
    }, 500);
    return () => clearTimeout(t);
  }, [numCedula, letraCedula]); // eslint-disable-line react-hooks/exhaustive-deps

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setErrores([]);
    setGuardando(true);
    try {
      const r = await fetch(apiUrl('/api/rrhh/trabajadores/registro'), {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nombre: nombreCompleto,
          cedula,
          tipo,
          cargo_codigo: tipo === 'obrero' ? cargoCodigo : '',
          cargo_oficina: tipo === 'oficina' ? cargoOficina : '',
          entidad: entidadId,
          obra: proyectoId,
          telefono,
          fecha_nacimiento: fechaNacimiento,
          direccion,
          contacto_emergencia_nombre: emergNombre,
          contacto_emergencia_telefono: emergTelefono,
          banco,
          tipo_cuenta: tipoCuenta,
          numero_cuenta: numeroCuenta,
          pago_movil: pagoMovil,
          fecha_ingreso: fechaIngreso,
          modalidad,
          frecuencia_pago: frecuencia,
          salario_mensual: tipo === 'oficina' ? salarioMensual : '',
          salario_mensual_moneda: moneda,
        }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        setErrores(Array.isArray(j.errores) && j.errores.length ? j.errores : [j.error || 'No se pudo guardar']);
        return;
      }
      setCreado({ id: j.id, nombre: nombreCompleto });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (ex) {
      setErrores([ex instanceof Error ? ex.message : 'No se pudo guardar']);
    } finally {
      setGuardando(false);
    }
  }

  function otro() {
    setCreado(null);
    setNombres('');
    setApellidos('');
    setNumCedula('');
    setFechaNacimiento('');
    setTelefono('');
    setDireccion('');
    setEmergNombre('');
    setEmergTelefono('');
    setBanco('');
    setTipoCuenta('');
    setNumeroCuenta('');
    setPagoMovil('');
    setCargoCodigo('');
    setCargoOficina('');
    setSalarioMensual('');
    setErrores([]);
  }

  const faltaCodigo = tipo === 'obrero' && !cargoCodigo;

  return (
    <div className="min-h-screen bg-[#0a0a0f] pb-28 text-zinc-100">
      <div className="mx-auto max-w-3xl px-4 pt-6">
        <Link href="/rrhh/trabajadores" className="mb-3 inline-flex items-center gap-1.5 text-xs font-semibold text-sky-300">
          <ArrowLeft className="h-3.5 w-3.5" /> Trabajadores
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="flex items-center gap-2 text-2xl font-bold">
            <UserPlus className="h-7 w-7 text-emerald-300" /> Nuevo trabajador
          </h1>
          <Link
            href="/rrhh/trabajadores/importar"
            className="inline-flex min-h-[2.75rem] items-center gap-1.5 rounded-xl border border-white/10 px-3 text-xs font-semibold text-zinc-200"
          >
            <Upload className="h-4 w-4" /> Importar varios
          </Link>
        </div>
        <p className="mt-1 text-sm text-zinc-400">
          Registro directo de trabajadores reales. El código de cargo es obligatorio para los obreros: de él salen el nivel y
          el salario diario del tabulador.
        </p>

        {errorCat ? <p className="mt-4 text-sm text-rose-300">{errorCat}</p> : null}

        {creado ? (
          <div className="mt-4 rounded-2xl border border-emerald-400/40 bg-emerald-950/30 p-4">
            <p className="flex items-center gap-2 font-semibold text-emerald-200">
              <CheckCircle2 className="h-5 w-5" /> {creado.nombre} quedó registrado.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Link
                href={hrefFichaTrabajador(creado.id)}
                className="inline-flex min-h-[2.75rem] items-center rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white"
              >
                Ver ficha
              </Link>
              <button
                type="button"
                onClick={otro}
                className="inline-flex min-h-[2.75rem] items-center rounded-xl border border-white/10 px-4 text-xs font-bold"
              >
                Registrar otro
              </button>
              <button
                type="button"
                onClick={() => router.push('/rrhh/trabajadores')}
                className="inline-flex min-h-[2.75rem] items-center rounded-xl border border-white/10 px-4 text-xs font-bold"
              >
                Ir al listado
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={(e) => void guardar(e)} className="mt-4 space-y-4">
            <section className={seccion}>
              <p className={label}>Tipo de trabajador</p>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {(['obrero', 'oficina'] as Tipo[]).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => cambiarTipo(t)}
                    className={`min-h-[3rem] rounded-xl border px-3 text-sm font-bold ${
                      tipo === t ? 'border-emerald-400 bg-emerald-950/40 text-emerald-200' : 'border-white/10 text-zinc-300'
                    }`}
                  >
                    {t === 'obrero' ? 'Obrero' : 'Personal de oficina'}
                  </button>
                ))}
              </div>
            </section>

            <section className={`${seccion} space-y-3`}>
              <p className="text-sm font-bold text-zinc-200">Datos personales</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className={label}>
                  Nombres *
                  <input className={input} value={nombres} onChange={(e) => setNombres(e.target.value)} autoComplete="given-name" required />
                </label>
                <label className={label}>
                  Apellidos *
                  <input className={input} value={apellidos} onChange={(e) => setApellidos(e.target.value)} autoComplete="family-name" required />
                </label>
              </div>
              <div>
                <span className={label}>Cédula *</span>
                <div className="mt-1 flex gap-2">
                  <select
                    value={letraCedula}
                    onChange={(e) => setLetraCedula(e.target.value as 'V' | 'E')}
                    className="h-12 w-20 rounded-xl border border-white/10 bg-black/40 px-2 text-base"
                    aria-label="Nacionalidad de la cédula"
                  >
                    <option value="V">V</option>
                    <option value="E">E</option>
                  </select>
                  <input
                    className="h-12 w-full rounded-xl border border-white/10 bg-black/40 px-3 text-base tabular-nums placeholder:text-zinc-600"
                    value={numCedula}
                    onChange={(e) => setNumCedula(e.target.value)}
                    inputMode="numeric"
                    placeholder="12345678"
                    required
                  />
                </div>
                {dupInfo ? (
                  <p className="mt-1 text-xs text-rose-300">
                    Ya existe un trabajador con esta cédula: {dupInfo.nombre || 'sin nombre'}.{' '}
                    <Link href={hrefFichaTrabajador(dupInfo.id)} className="underline">
                      Ver su ficha
                    </Link>
                  </p>
                ) : null}
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className={label}>
                  Fecha de nacimiento
                  <input type="date" className={input} value={fechaNacimiento} onChange={(e) => setFechaNacimiento(e.target.value)} />
                </label>
                <label className={label}>
                  Teléfono
                  <input className={input} value={telefono} onChange={(e) => setTelefono(e.target.value)} inputMode="tel" placeholder="0414-1234567" />
                </label>
              </div>
              <label className={label}>
                Dirección
                <input className={input} value={direccion} onChange={(e) => setDireccion(e.target.value)} />
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className={label}>
                  Contacto de emergencia
                  <input className={input} value={emergNombre} onChange={(e) => setEmergNombre(e.target.value)} placeholder="Nombre y parentesco" />
                </label>
                <label className={label}>
                  Teléfono de emergencia
                  <input className={input} value={emergTelefono} onChange={(e) => setEmergTelefono(e.target.value)} inputMode="tel" />
                </label>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className={label}>
                  Banco
                  <input className={input} value={banco} onChange={(e) => setBanco(e.target.value)} placeholder="Ej. Banesco" />
                </label>
                <label className={label}>
                  Tipo de cuenta
                  <select className={input} value={tipoCuenta} onChange={(e) => setTipoCuenta(e.target.value)}>
                    <option value="">—</option>
                    <option value="corriente">Corriente</option>
                    <option value="ahorro">Ahorro</option>
                  </select>
                </label>
                <label className={label}>
                  Número de cuenta
                  <input className={input} value={numeroCuenta} onChange={(e) => setNumeroCuenta(e.target.value)} inputMode="numeric" placeholder="20 dígitos" />
                </label>
                <label className={label}>
                  Pago móvil
                  <input className={input} value={pagoMovil} onChange={(e) => setPagoMovil(e.target.value)} placeholder="Banco · teléfono · cédula" />
                </label>
              </div>
            </section>

            <section className={`${seccion} space-y-3`}>
              <p className="text-sm font-bold text-zinc-200">Empresa, obra y cargo</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className={label}>
                  Entidad empleadora *
                  <select className={input} value={entidadId} onChange={(e) => setEntidadId(e.target.value)} required>
                    <option value="">Elige la entidad…</option>
                    {(cat?.entidades ?? []).map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.nombre}
                      </option>
                    ))}
                  </select>
                </label>
                <label className={label}>
                  Obra
                  <select className={input} value={proyectoId} onChange={(e) => setProyectoId(e.target.value)}>
                    <option value="">Sin obra asignada</option>
                    {obrasFiltradas.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.nombre}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {tipo === 'obrero' ? (
                <div>
                  <span className={label}>Cargo (código del tabulador) *</span>
                  <div className="mt-1">
                    <SelectorCargoBuscable cargos={cat?.cargos ?? []} value={cargoCodigo} onChange={setCargoCodigo} />
                  </div>
                  {cargoSel ? (
                    <div className="mt-2 grid grid-cols-3 gap-2 rounded-xl border border-emerald-400/30 bg-emerald-950/20 p-3 text-center">
                      <div>
                        <p className="text-[10px] uppercase text-zinc-400">Nivel</p>
                        <p className="text-lg font-bold text-emerald-200">{cargoSel.nivel}</p>
                      </div>
                      <div>
                        <p className="text-[10px] uppercase text-zinc-400">Bs./día</p>
                        <p className="text-lg font-bold text-emerald-200">{fmtBs(cargoSel.salario_diario_ves)}</p>
                      </div>
                      <div>
                        <p className="text-[10px] uppercase text-zinc-400">Bs./semana</p>
                        <p className="text-lg font-bold text-emerald-200">
                          {fmtBs(cargoSel.salario_diario_ves != null ? cargoSel.salario_diario_ves * 7 : null)}
                        </p>
                      </div>
                      {cat?.tabulador_vigencia ? (
                        <p className="col-span-3 text-[10px] text-zinc-500">Tabulador vigente desde {cat.tabulador_vigencia}</p>
                      ) : null}
                    </div>
                  ) : faltaCodigo ? (
                    <p className="mt-1 text-xs text-amber-300">⚠ Cargo sin código, no se puede calcular el salario</p>
                  ) : null}
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className={label}>
                    Cargo *
                    <input className={input} value={cargoOficina} onChange={(e) => setCargoOficina(e.target.value)} placeholder="Ej. Asistente administrativo" required />
                  </label>
                  <div className="grid grid-cols-[1fr_5.5rem] gap-2">
                    <label className={label}>
                      Salario mensual *
                      <input className={input} value={salarioMensual} onChange={(e) => setSalarioMensual(e.target.value)} inputMode="decimal" required />
                    </label>
                    <label className={label}>
                      Moneda
                      <select className={input} value={moneda} onChange={(e) => setMoneda(e.target.value as 'VES' | 'USD')}>
                        <option value="VES">Bs.</option>
                        <option value="USD">USD</option>
                      </select>
                    </label>
                  </div>
                  {cat ? (
                    <p className="text-[11px] text-zinc-500 sm:col-span-2">
                      Salario mínimo legal de referencia: Bs. {fmtBs(cat.salario_minimo_mensual_ves)} al mes.
                    </p>
                  ) : null}
                </div>
              )}
            </section>

            <section className={`${seccion} space-y-3`}>
              <p className="text-sm font-bold text-zinc-200">Ingreso y forma de pago</p>
              <div className="grid gap-3 sm:grid-cols-3">
                <label className={label}>
                  Fecha de ingreso *
                  <input type="date" className={input} value={fechaIngreso} onChange={(e) => setFechaIngreso(e.target.value)} required />
                </label>
                <label className={label}>
                  Modalidad de liquidación
                  <select className={input} value={modalidad} onChange={(e) => setModalidad(e.target.value as typeof modalidad)}>
                    <option value="paquete">Paquete (semana por mes)</option>
                    <option value="convencion">Convención colectiva</option>
                    <option value="ley">Ley (LOTTT)</option>
                  </select>
                </label>
                <label className={label}>
                  Frecuencia de pago
                  <select className={input} value={frecuencia} onChange={(e) => setFrecuencia(e.target.value as typeof frecuencia)}>
                    <option value="semanal">Semanal</option>
                    <option value="quincenal">Quincenal</option>
                    <option value="mensual">Mensual</option>
                  </select>
                </label>
              </div>
            </section>

            {errores.length ? (
              <ul className="rounded-xl border border-rose-400/40 bg-rose-950/30 p-3 text-sm text-rose-200">
                {errores.map((x) => (
                  <li key={x}>• {x}</li>
                ))}
              </ul>
            ) : null}

            <button
              type="submit"
              disabled={guardando || !cat || Boolean(dupInfo) || faltaCodigo}
              className="flex min-h-[3.25rem] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 text-sm font-black uppercase text-white disabled:opacity-50"
            >
              {guardando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Guardar trabajador
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
