'use client';

import { etiquetaTipoSangre } from '@/lib/registro/tipoSangre';
import CampoParentesco from '@/components/registro/CampoParentesco';

import type { HojaVidaObreroCompleta, SiNo } from '@/lib/talento/hojaVidaObreroCompleta';

type Props = {
  value: HojaVidaObreroCompleta;
  onChange: (next: HojaVidaObreroCompleta) => void;
  /** Cargo fijado por RRHH / solicitud; el obrero no puede modificarlo. */
  cargoFijo?: string;
};

function inpCls() {
  return 'mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900';
}

/** Normaliza a `yyyy-mm-dd` para `<input type="date">` (acepta dd/mm/yyyy y yyyy-mm-dd). */
function aFechaInput(raw: string): string {
  const s = raw.trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/);
  if (!m) return '';
  const dd = m[1]!.padStart(2, '0');
  const mm = m[2]!.padStart(2, '0');
  const yyyy = m[3]!;
  return `${yyyy}-${mm}-${dd}`;
}

function lab() {
  return 'block text-[11px] font-semibold text-slate-600';
}

function SiNoField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: SiNo;
  onChange: (v: SiNo) => void;
}) {
  return (
    <label className="block">
      <span className={lab()}>{label}</span>
      <select className={inpCls()} value={value} onChange={(e) => onChange(e.target.value as SiNo)}>
        <option value="">—</option>
        <option value="si">Sí</option>
        <option value="no">No</option>
      </select>
    </label>
  );
}

function Sec({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <details open className="rounded-xl border border-slate-200 bg-white px-3 py-2">
      <summary className="cursor-pointer text-sm font-bold text-slate-900">{title}</summary>
      <div className="mt-3 grid gap-2 pb-2 sm:grid-cols-2">{children}</div>
    </details>
  );
}

export default function OnboardingHojaVidaLegalForm({ value, onChange, cargoFijo = '' }: Props) {
  const cargoBloqueado = (cargoFijo.trim() || value.contratacion.cargoUOficio || '').trim();
  const ivssBloqueado = value.datosPersonales.inscripcionIvss;
  const commit = (next: HojaVidaObreroCompleta) => {
    // Cargo e inscripción IVSS los define RRHH; el obrero no los modifica.
    onChange({
      ...next,
      contratacion: { cargoUOficio: cargoBloqueado },
      datosPersonales: {
        ...next.datosPersonales,
        inscripcionIvss: ivssBloqueado,
      },
    });
  };

  const d = value.datosPersonales;
  const setDp = (patch: Partial<typeof d>) =>
    commit({
      ...value,
      datosPersonales: {
        ...value.datosPersonales,
        ...patch,
        inscripcionIvss: ivssBloqueado,
      },
    });

  const setIns = (patch: Partial<(typeof value)['instruccionCapacitacion']>) =>
    commit({ ...value, instruccionCapacitacion: { ...value.instruccionCapacitacion, ...patch } });

  const setGre = (patch: Partial<(typeof value)['actividadGremial']>) =>
    commit({ ...value, actividadGremial: { ...value.actividadGremial, ...patch } });

  const setPm = (patch: Partial<(typeof value)['pesoMedidas']>) =>
    commit({ ...value, pesoMedidas: { ...value.pesoMedidas, ...patch } });

  const setDep = (i: number, patch: Partial<(typeof value.familiaresDependientes)[0]>) => {
    const fam = [...value.familiaresDependientes];
    fam[i] = { ...fam[i], ...patch };
    commit({ ...value, familiaresDependientes: fam });
  };

  const setTp = (i: number, patch: Partial<(typeof value.trabajosPrevios)[0]>) => {
    const tp = [...value.trabajosPrevios];
    tp[i] = { ...tp[i], ...patch };
    commit({ ...value, trabajosPrevios: tp });
  };

  return (
    <div className="space-y-3 text-slate-900">
      <Sec title="Datos personales del trabajador">
        <label className="block">
          <span className={lab()}>Primer nombre</span>
          <input className={inpCls()} value={d.primerNombre} onChange={(e) => setDp({ primerNombre: e.target.value })} />
        </label>
        <label className="block">
          <span className={lab()}>Segundo nombre</span>
          <input
            className={inpCls()}
            value={d.segundoNombre}
            onChange={(e) => setDp({ segundoNombre: e.target.value })}
          />
        </label>
        <label className="block">
          <span className={lab()}>Primer apellido</span>
          <input
            className={inpCls()}
            value={d.primerApellido}
            onChange={(e) => setDp({ primerApellido: e.target.value })}
          />
        </label>
        <label className="block">
          <span className={lab()}>Segundo apellido</span>
          <input
            className={inpCls()}
            value={d.segundoApellido}
            onChange={(e) => setDp({ segundoApellido: e.target.value })}
          />
        </label>
        <label className="block">
          <span className={lab()}>Cédula de identidad</span>
          <input
            className={inpCls()}
            value={d.cedulaIdentidad}
            onChange={(e) => setDp({ cedulaIdentidad: e.target.value })}
          />
        </label>
        <label className="block">
          <span className={lab()}>Edad</span>
          <input className={inpCls()} value={d.edad} onChange={(e) => setDp({ edad: e.target.value })} />
        </label>
        <label className="block">
          <span className={lab()}>Estado civil</span>
          <input className={inpCls()} value={d.estadoCivil} onChange={(e) => setDp({ estadoCivil: e.target.value })} />
        </label>
        <label className="block">
          <span className={lab()}>Lugar de nacimiento</span>
          <input
            className={inpCls()}
            value={d.lugarNacimiento}
            onChange={(e) => setDp({ lugarNacimiento: e.target.value })}
          />
        </label>
        <label className="block">
          <span className={lab()}>País de nacimiento</span>
          <input
            className={inpCls()}
            value={d.paisNacimiento}
            onChange={(e) => setDp({ paisNacimiento: e.target.value })}
          />
        </label>
        <label className="block">
          <span className={lab()}>Fecha de nacimiento</span>
          <input
            type="date"
            className={inpCls()}
            value={aFechaInput(d.fechaNacimiento)}
            max={new Date().toISOString().slice(0, 10)}
            min="1920-01-01"
            onChange={(e) => setDp({ fechaNacimiento: e.target.value })}
          />
        </label>
        <label className="block">
          <span className={lab()}>Nacionalidad</span>
          <input
            className={inpCls()}
            value={d.nacionalidad}
            onChange={(e) => setDp({ nacionalidad: e.target.value })}
          />
        </label>
        <label className="block">
          <span className={lab()}>Celular</span>
          <input className={inpCls()} value={d.celular} onChange={(e) => setDp({ celular: e.target.value })} />
        </label>
        <label className="block">
          <span className={lab()}>Tel. habitación</span>
          <input
            className={inpCls()}
            value={d.telHabitacion}
            onChange={(e) => setDp({ telHabitacion: e.target.value })}
          />
        </label>
        <label className="block sm:col-span-2">
          <span className={lab()}>Correo electrónico</span>
          <input
            className={inpCls()}
            type="email"
            value={d.correoElectronico}
            onChange={(e) => setDp({ correoElectronico: e.target.value })}
          />
        </label>
        <label className="block sm:col-span-2">
          <span className={lab()}>Dirección / domicilio</span>
          <textarea
            rows={2}
            className={inpCls()}
            value={d.direccionDomicilio}
            onChange={(e) => setDp({ direccionDomicilio: e.target.value })}
          />
        </label>
        <div className="sm:col-span-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
          <p className="font-semibold text-slate-900">Inscripción IVSS</p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Lo completa RRHH. El obrero no responde esta pregunta aquí.
          </p>
          {d.inscripcionIvss === 'si' || d.inscripcionIvss === 'no' ? (
            <p className="mt-1 text-sm font-semibold text-slate-900">
              {d.inscripcionIvss === 'si' ? 'Sí' : 'No'}
            </p>
          ) : null}
        </div>
        <SiNoField label="Zurdo" value={d.zurdo} onChange={(v) => setDp({ zurdo: v })} />
      </Sec>

      <Sec title="Datos de la contratación">
        <div className="sm:col-span-2">
          <span className={lab()}>Cargo u oficio a desempeñar</span>
          <p
            className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-100 px-2.5 py-2 text-sm font-semibold text-slate-900 select-none"
            aria-readonly="true"
          >
            {cargoBloqueado || '—'}
          </p>
          <span className="mt-1 block text-[10px] text-slate-500">
            Definido por RRHH / la solicitud. El obrero no puede cambiarlo.
          </span>
        </div>
      </Sec>

      {/* Certificado de antecedentes penales: omitido en onboarding por ahora (sigue en modelo/PDF). */}

      <Sec title="Instrucción y capacitación">
        <SiNoField label="Sabe leer" value={value.instruccionCapacitacion.sabeLeer} onChange={(v) => setIns({ sabeLeer: v })} />
        {(
          [
            ['instruccionPrimaria', 'Instrucción primaria'],
            ['instruccionSecundaria', 'Instrucción secundaria'],
            ['tecnica', 'Técnica'],
            ['superior', 'Superior'],
          ] as const
        ).map(([key, label]) => (
          <label key={key} className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={value.instruccionCapacitacion[key]}
              onChange={(e) => setIns({ [key]: e.target.checked })}
            />
            {label}
          </label>
        ))}
        <label className="block sm:col-span-2">
          <span className={lab()}>Profesión u oficio actual</span>
          <input
            className={inpCls()}
            value={value.instruccionCapacitacion.profesionUOficioActual}
            onChange={(e) => setIns({ profesionUOficioActual: e.target.value })}
          />
        </label>
      </Sec>

      <Sec title="Actividad gremial o sindical">
        <SiNoField
          label="¿Realiza actividad gremial o sindical?"
          value={value.actividadGremial.realizaActividad}
          onChange={(v) => {
            if (v === 'no') {
              setGre({
                realizaActividad: 'no',
                federacionSindicatoGremio: '',
                cargoQueEjerce: '',
              });
              return;
            }
            setGre({ realizaActividad: v });
          }}
        />
        {value.actividadGremial.realizaActividad === 'si' ? (
          <>
            <label className="block sm:col-span-2">
              <span className={lab()}>Federación / Sindicato / Gremio</span>
              <input
                className={inpCls()}
                value={value.actividadGremial.federacionSindicatoGremio}
                onChange={(e) => setGre({ federacionSindicatoGremio: e.target.value })}
              />
            </label>
            <label className="block sm:col-span-2">
              <span className={lab()}>Cargo que ejerce</span>
              <input
                className={inpCls()}
                value={value.actividadGremial.cargoQueEjerce}
                onChange={(e) => setGre({ cargoQueEjerce: e.target.value })}
              />
            </label>
          </>
        ) : null}
      </Sec>

      <Sec title="Antecedentes médicos">
        <div className="sm:col-span-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-3 text-xs leading-relaxed text-amber-950">
          <p className="font-semibold">Lo completa el médico de la entidad</p>
          <p className="mt-1 text-amber-900/90">
            Esta sección se rellena cuando el médico de la empresa realice el chequeo médico. El obrero no la modifica
            en este formulario.
          </p>
          {(value.antecedentesMedicos.tipoSangre.trim() ||
            value.antecedentesMedicos.enfermedadesPadecidas.trim() ||
            value.antecedentesMedicos.incapacidadesFisicasOFuncionales.trim() ||
            value.antecedentesMedicos.efectuadoPor.trim() ||
            value.antecedentesMedicos.examenMedicoPrevio) && (
            <dl className="mt-3 grid gap-1.5 border-t border-amber-200/80 pt-2 text-[11px] text-slate-700">
              {value.antecedentesMedicos.examenMedicoPrevio ? (
                <div>
                  <dt className="inline font-semibold">Examen médico previo: </dt>
                  <dd className="inline">
                    {value.antecedentesMedicos.examenMedicoPrevio === 'si' ? 'Sí' : 'No'}
                  </dd>
                </div>
              ) : null}
              {value.antecedentesMedicos.efectuadoPor.trim() ? (
                <div>
                  <dt className="inline font-semibold">Efectuado por: </dt>
                  <dd className="inline">{value.antecedentesMedicos.efectuadoPor}</dd>
                </div>
              ) : null}
              {value.antecedentesMedicos.tipoSangre.trim() ? (
                <div>
                  <dt className="inline font-semibold">Tipo de sangre: </dt>
                  <dd className="inline">{etiquetaTipoSangre(value.antecedentesMedicos.tipoSangre)}</dd>
                </div>
              ) : null}
              {value.antecedentesMedicos.enfermedadesPadecidas.trim() ? (
                <div>
                  <dt className="inline font-semibold">Enfermedades: </dt>
                  <dd className="inline">{value.antecedentesMedicos.enfermedadesPadecidas}</dd>
                </div>
              ) : null}
              {value.antecedentesMedicos.incapacidadesFisicasOFuncionales.trim() ? (
                <div>
                  <dt className="inline font-semibold">Incapacidades: </dt>
                  <dd className="inline">{value.antecedentesMedicos.incapacidadesFisicasOFuncionales}</dd>
                </div>
              ) : null}
            </dl>
          )}
        </div>
      </Sec>

      <Sec title="Peso y medidas">
        {(
          [
            ['peso', 'Peso'],
            ['estatura', 'Estatura'],
            ['tallaCamisa', 'Talla camisa'],
            ['tallaPantalon', 'Talla pantalón'],
            ['tallaBragas', 'Talla bragas'],
            ['medidaBotas', 'Medida botas'],
          ] as const
        ).map(([k, labl]) => (
          <label key={k} className="block">
            <span className={lab()}>{labl}</span>
            <input
              className={inpCls()}
              value={value.pesoMedidas[k]}
              onChange={(e) => setPm({ [k]: e.target.value })}
            />
          </label>
        ))}
        <label className="block sm:col-span-2">
          <span className={lab()}>Observaciones peso/medidas</span>
          <textarea
            rows={2}
            className={inpCls()}
            value={value.pesoMedidas.observaciones}
            onChange={(e) => setPm({ observaciones: e.target.value })}
          />
        </label>
      </Sec>

      <Sec title="Familiares dependientes (5)">
        {value.familiaresDependientes.map((dep, i) => (
          <div key={i} className="sm:col-span-2 rounded-lg border border-slate-100 p-2 space-y-2">
            <p className="text-xs font-bold text-slate-800">Dependiente {i + 1}</p>
            <div className="grid gap-2 sm:grid-cols-2">
              <input
                placeholder="Nombre"
                className={inpCls()}
                value={dep.nombre}
                onChange={(e) => setDep(i, { nombre: e.target.value })}
              />
              <input
                placeholder="Apellido"
                className={inpCls()}
                value={dep.apellido}
                onChange={(e) => setDep(i, { apellido: e.target.value })}
              />
              <CampoParentesco
                inputClassName={inpCls()}
                value={dep.parentesco}
                onChange={(v) => setDep(i, { parentesco: v })}
              />
              <input
                placeholder="Fecha nac."
                className={inpCls()}
                value={dep.fechaNacimiento}
                onChange={(e) => setDep(i, { fechaNacimiento: e.target.value })}
              />
              <label className="flex items-center gap-2 text-xs sm:col-span-2">
                <input
                  type="checkbox"
                  checked={dep.noAplica}
                  onChange={(e) => setDep(i, { noAplica: e.target.checked })}
                />
                No (no aplica / no informa)
              </label>
            </div>
          </div>
        ))}
      </Sec>

      <Sec title="Datos de trabajos previos (2)">
        {value.trabajosPrevios.map((t, i) => (
          <div key={i} className="sm:col-span-2 rounded-lg border border-slate-100 p-2 space-y-2">
            <p className="text-xs font-bold text-slate-800">Experiencia {i + 1}</p>
            <input
              placeholder="Empresa o patrono"
              className={inpCls()}
              value={t.empresaPatrono}
              onChange={(e) => setTp(i, { empresaPatrono: e.target.value })}
            />
            <input
              placeholder="Lugar"
              className={inpCls()}
              value={t.lugar}
              onChange={(e) => setTp(i, { lugar: e.target.value })}
            />
            <input
              placeholder="Oficio o cargo"
              className={inpCls()}
              value={t.oficioOCargo}
              onChange={(e) => setTp(i, { oficioOCargo: e.target.value })}
            />
            <input
              placeholder="Duración"
              className={inpCls()}
              value={t.duracion}
              onChange={(e) => setTp(i, { duracion: e.target.value })}
            />
            <input
              placeholder="Fecha de retiro"
              className={inpCls()}
              value={t.fechaRetiro}
              onChange={(e) => setTp(i, { fechaRetiro: e.target.value })}
            />
            <textarea
              placeholder="Motivo del retiro"
              rows={2}
              className={inpCls()}
              value={t.motivoRetiro}
              onChange={(e) => setTp(i, { motivoRetiro: e.target.value })}
            />
          </div>
        ))}
      </Sec>
    </div>
  );
}
