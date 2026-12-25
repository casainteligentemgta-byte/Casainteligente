'use client';

import { ChevronLeft, ChevronRight, Plus, Trash2 } from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { antecedentesPenalesJson, buildHojaVidaFromGacetaForm } from '@/lib/registro/buildHojaVidaFromGacetaForm';
import {
  emptyExperienciaPostulacion,
  emptyFamiliarPostulacion,
  initialGacetaPostulacionForm,
  type GacetaPostulacionFormState,
} from '@/lib/registro/gacetaPostulacionTypes';
import {
  captacionFormJsonSchema,
  captacionStep4Schema,
} from '@/lib/registro/captacionPlanillaSchema';
import { nombresLegadoDesdeGaceta } from '@/lib/registro/ciEmpleadosNombresLegado';
import { uploadTalentoPublicFile } from '@/lib/registro/uploadTalentoPublic';
import CampoFotoFrente from '@/components/registro/CampoFotoFrente';
import CampoParentesco from '@/components/registro/CampoParentesco';
import RegistroExamenPrimero from '@/components/registro/RegistroExamenPrimero';
import { uuidV4 } from '@/lib/registro/uuidCompat';
import { apiUrl } from '@/lib/http/apiUrl';
import { createClient } from '@/lib/supabase/client';
import { createClientConInvitacion } from '@/lib/supabase/clientInvitacion';
import { edadDesdeFechaNacimiento } from '@/lib/configuracion/representanteCedula';
import { normalizarParentesco } from '@/lib/registro/parentesco';
import { mensajeErrorGuardadoPostulacion, normalizarEstaturaM, normalizarPesoKg } from '@/lib/registro/medidasCorporales';
import {
  OPCIONES_TIPO_SANGRE,
  esTipoSangreConocido,
  normalizarTipoSangre,
  valorSelectTipoSangre,
} from '@/lib/registro/tipoSangre';
import { CARGOS_OBREROS, cargoPorCodigo, tipoVacantePorNivel } from '@/lib/constants/cargosObreros';
import {
  ESTADOS_CIVILES_HV,
  ESTADOS_VE_HV,
  NACIONALIDADES_HV,
  PAISES_NACIMIENTO_HV,
  PREFIJOS_CELULAR_VE,
  composeCedulaHv,
  composeCelularVe,
  parseCedulaHv,
  parseCelularVe,
  type LetraCedulaHv,
  celularDesdeEntrada,
} from '@/lib/registro/catalogosHojaVidaVe';

import type { FirmaDigitalGuardado } from './components/FirmaDigital';

const FirmaDigital = dynamic(() => import('./components/FirmaDigital'), { ssr: false });

const inputClass =
  'mt-1 w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-sm text-white placeholder:text-zinc-600 outline-none transition focus:border-[#FF9500] focus:ring-1 focus:ring-[#FF9500]/40';
const inputFlexClass =
  'min-w-0 flex-1 rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-sm text-white placeholder:text-zinc-600 outline-none transition focus:border-[#FF9500] focus:ring-1 focus:ring-[#FF9500]/40';
const inputCompactClass =
  'shrink-0 rounded-xl border border-white/10 bg-white/5 px-2 py-2.5 text-sm text-white outline-none transition focus:border-[#FF9500] focus:ring-1 focus:ring-[#FF9500]/40';
const labelClass = 'block text-[10px] font-bold uppercase tracking-wide text-zinc-500';

const STEPS_CAPTACION = [
  'Trabajador',
  'Conducta',
  'Educación',
  'Sindicato',
  'Salud',
  'Medidas',
  'Familiares',
  'Trabajos previos',
] as const;
const STEPS_FULL = [
  'Trabajador',
  'Conducta',
  'Educación',
  'Sindicato',
  'Salud',
  'Medidas',
  'Familiares',
  'Trabajos previos',
  'Firma digital',
] as const;

type NeedLoaded = {
  id: string;
  title: string | null;
  cargo_nombre: string | null;
  cargo_codigo: string | null;
  cargo_nivel: number | null;
  tipo_vacante: string | null;
  protocol_active: boolean | null;
  proyecto_modulo_id: string | null;
  /** Vacante con «examen primero»: datos básicos → evaluación → hoja de vida. */
  examen_primero?: boolean | null;
};

function parseOptionalInt(s: string): number | null {
  const n = parseInt(s.trim(), 10);
  return Number.isFinite(n) ? n : null;
}

function parseOptionalNum(s: string): number | null {
  const n = parseFloat(s.trim().replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

export default function RegistroPorNeedCliente({
  needId: needIdProp,
  captacionToken: captacionTokenProp,
  sinEvaluacion: sinEvaluacionProp,
}: {
  needId?: string;
  captacionToken?: string;
  /** Código del enlace «sin evaluación» de la solicitud (lo valida el servidor). */
  sinEvaluacion?: string;
}) {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();

  const needId = (needIdProp ?? '').trim();
  const captacionToken = (captacionTokenProp ?? '').trim();
  const captacionMode = Boolean(captacionToken);
  const STEP_LABELS = useMemo(() => (captacionMode ? STEPS_CAPTACION : STEPS_FULL), [captacionMode]);
  const lastStepIndex = STEP_LABELS.length - 1;

  const [metaPhase, setMetaPhase] = useState<'loading' | 'ready' | 'closed' | 'error'>('loading');
  const [metaError, setMetaError] = useState<string | null>(null);
  const [need, setNeed] = useState<NeedLoaded | null>(null);
  const [proyectoNombre, setProyectoNombre] = useState('');

  const [step, setStep] = useState(0);
  const [form, setForm] = useState<GacetaPostulacionFormState>(() => initialGacetaPostulacionForm());
  const [firma, setFirma] = useState<FirmaDigitalGuardado | null>(null);
  const [enviando, setEnviando] = useState(false);

  /**
   * Enlace abierto por obra: la vacante no trae oficio fijo y el trabajador declara el suyo.
   * RRHH lo confirma o corrige antes de generar el contrato.
   */
  const [oficioCodigo, setOficioCodigo] = useState('');
  const sinOficioFijo = Boolean(need) && !(need?.cargo_codigo ?? '').trim();
  const oficioElegido = useMemo(
    () => (sinOficioFijo && oficioCodigo ? (cargoPorCodigo(oficioCodigo) ?? null) : null),
    [sinOficioFijo, oficioCodigo],
  );

  const cargoEtiqueta = useMemo(() => {
    if (oficioElegido) return oficioElegido.nombre;
    const n = (need?.cargo_nombre ?? '').trim() || (need?.title ?? '').trim();
    return n || 'Vacante';
  }, [need, oficioElegido]);

  useEffect(() => {
    if (!needId && !captacionToken) {
      setMetaPhase('error');
      setMetaError('Enlace de registro no válido.');
      return;
    }

    let alive = true;
    (async () => {
      setMetaPhase('loading');
      setMetaError(null);

      // La vacante la entrega el servidor (por el token de captación o por su identificador):
      // la tabla de vacantes ya no se lee desde el navegador.
      const url = captacionToken
        ? `/api/reclutamiento/captacion-meta?token=${encodeURIComponent(captacionToken)}`
        : `/api/reclutamiento/vacante?need=${encodeURIComponent(needId)}`;
      let res: Response;
      try {
        res = await fetch(url, { cache: 'no-store' });
      } catch {
        if (!alive) return;
        setMetaPhase('error');
        setMetaError('No se pudo cargar la vacante. Revisa tu conexión e intenta de nuevo.');
        return;
      }
      const j = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        message?: string;
        need?: NeedLoaded;
        proyectoNombre?: string;
      };
      if (!alive) return;
      if (!res.ok) {
        if (res.status === 410) {
          setMetaPhase('closed');
          setMetaError(null);
          return;
        }
        setMetaPhase('error');
        setMetaError(
          j.message ??
            j.error ??
            (captacionToken ? 'No se pudo validar el enlace.' : 'No se encontró la vacante o el enlace expiró.'),
        );
        return;
      }
      if (!j.need) {
        setMetaPhase('error');
        setMetaError('Respuesta inválida del servidor.');
        return;
      }
      setNeed(j.need);
      if (j.need.protocol_active === false) {
        setMetaPhase('closed');
        return;
      }
      setProyectoNombre((j.proyectoNombre ?? '').trim());
      setMetaPhase('ready');
    })();
    return () => {
      alive = false;
    };
  }, [needId, captacionToken]);

  const setF = useCallback(<K extends keyof GacetaPostulacionFormState>(key: K, value: GacetaPostulacionFormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  }, []);

  function validarPaso(i: number): string | null {
    if (i === 0) {
      if (sinOficioFijo && !oficioElegido) return 'Elige tu oficio.';
      if (!form.primerNombre.trim()) return 'Indica al menos el primer nombre.';
      if (!form.primerApellido.trim()) return 'Indica al menos el primer apellido.';
      const ced = parseCedulaHv(form.cedula);
      if (!ced.numero || ced.numero.length < 6) return 'Indica la cédula (V o E y el número).';
      const cel = parseCelularVe(form.celular);
      if (!cel.numero || cel.numero.length !== 7) return 'Indica el celular con prefijo venezolano y 7 dígitos.';
      if (!form.direccion.trim()) return 'Indica la dirección / domicilio.';
      if (!form.fechaNacimiento.trim()) return 'Indica la fecha de nacimiento.';
      if (!form.fotoPerfilFile) return 'Toma la foto de frente (cara en el óvalo).';
      if (!form.fotoCedulaFile) return 'Sube la foto de la cédula.';
    }
    if (i === 1) {
      if (!form.antecedentes.tiene) return 'Indica si tiene antecedentes penales (sí / no).';
    }
    if (i === 5) {
      const pesoN = normalizarPesoKg(form.peso);
      if (pesoN.error) return pesoN.error;
      const estN = normalizarEstaturaM(form.estatura);
      if (estN.error) return estN.error;
    }
    if (i === 4) {
      if (
        form.examenMedico &&
        (!form.examenMedicoEfectuadoPor.trim() || !form.examenMedicoFecha.trim())
      ) {
        return 'Si hubo examen médico previo, indica efectuado por y la fecha.';
      }
    }
    const firmaStep = captacionMode ? -1 : 8;
    if (i === firmaStep && !captacionMode) {
      if (!firma) return 'Dibuja y pulsa «Guardar firma» antes de enviar la postulación.';
    }
    return null;
  }

  async function onSubmit() {
    for (let s = 0; s < STEP_LABELS.length; s++) {
      const err = validarPaso(s);
      if (err) {
        toast.error(err);
        setStep(s);
        return;
      }
    }

    if (captacionMode) {
      const p4 = captacionStep4Schema.safeParse({ familiares: form.familiares, experiencia: form.experiencia });
      if (!p4.success) {
        const msg = p4.error.flatten().formErrors[0] ?? 'Revisa familiares y al menos dos empleos anteriores.';
        toast.error(msg);
        setStep(7);
        return;
      }
      const { fotoPerfilFile: _fp, fotoCedulaFile: _fc, ...formJson } = form;
      const parsed = captacionFormJsonSchema.safeParse(formJson);
      if (!parsed.success) {
        toast.error('Revisa los datos del formulario antes de enviar.');
        setStep(0);
        return;
      }
    }

    if (!need) return;
    setEnviando(true);
    try {
      const needRowId = need.id;
      const stagingId = uuidV4();
      let fotoPerfil = '';
      let fotoCedula = '';
      if (form.fotoPerfilFile) {
        const up = await uploadTalentoPublicFile(supabase, {
          needId: needRowId,
          stagingId,
          kind: 'perfil',
          file: form.fotoPerfilFile,
        });
        if (up.error || !up.publicUrl) {
          toast.error(up.error ?? 'No se pudo subir la foto de frente.');
          return;
        }
        fotoPerfil = up.publicUrl;
      }
      if (form.fotoCedulaFile) {
        const up = await uploadTalentoPublicFile(supabase, {
          needId: needRowId,
          stagingId,
          kind: 'cedula',
          file: form.fotoCedulaFile,
        });
        if (up.error || !up.publicUrl) {
          toast.error(up.error ?? 'No se pudo subir la foto de cédula.');
          return;
        }
        fotoCedula = up.publicUrl;
      }

      if (captacionMode) {
        const res = await fetch('/api/reclutamiento/captacion-completar', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            token: captacionToken,
            form: {
              ...form,
              fotoPerfilFile: undefined,
              fotoCedulaFile: undefined,
            },
            fotoPerfilUrl: fotoPerfil,
            fotoCedulaUrl: fotoCedula,
            firma: firma
              ? { dataUrl: firma.dataUrl, eventId: firma.eventId, capturedAtIso: firma.capturedAtIso }
              : undefined,
          }),
        });
        const body = (await res.json().catch(() => ({}))) as {
          error?: string;
          hint?: string;
          empleadoId?: string;
          exam_url?: string;
          post_hv_url?: string;
          color_exam_url?: string;
          exam_invite_error?: string;
        };
        if (!res.ok) {
          toast.error(body.error && /overflow|invalid input|violates|constraint|column|relation/i.test(body.error) ? mensajeErrorGuardadoPostulacion(body.error) : (body.error ?? 'No se pudo completar la captación automática.'));
          if (body.hint) toast.message(String(body.hint));
          return;
        }
        const eid = (body.empleadoId ?? '').trim();
        const nextUrl = body.post_hv_url || body.color_exam_url || body.exam_url;
        if (nextUrl && eid && typeof window !== 'undefined') {
          const nombrePost =
            `${form.primerNombre.trim()} ${form.primerApellido.trim()}`.replace(/\s+/g, ' ').trim() || 'Postulante';
          window.sessionStorage.setItem(
            `registro-examen-${eid}`,
            JSON.stringify({
              examUrl: nextUrl,
              nombre: nombrePost,
              whatsapp: form.celular.trim(),
              autoRedirect: true,
            }),
          );
        } else if (body.exam_invite_error) {
          toast.message(`Enlace de evaluación no disponible: ${body.exam_invite_error}`);
        }
        toast.success('Hoja de vida enviada. PDF generado; la hoja de empleo se arma al contratar.');
        router.push(
          `/registro/exito?empleadoId=${encodeURIComponent(eid)}&cedula=${encodeURIComponent(form.cedula.trim())}`,
        );
        return;
      }

      const hoja = buildHojaVidaFromGacetaForm(form, { fotoPerfil, fotoCedula: fotoCedula }, cargoEtiqueta);
      const nombreCompleto =
        `${form.primerApellido.trim()} ${form.segundoApellido.trim()}, ${form.primerNombre.trim()} ${form.segundoNombre.trim()}`
          .replace(/\s+/g, ' ')
          .trim();

      const familiaresJson = form.familiares
        .filter((r) => r.nombre.trim() || r.apellido.trim() || r.parentesco.trim())
        .map((r) => ({
          nombre: r.nombre.trim(),
          apellido: r.apellido.trim(),
          parentesco: normalizarParentesco(r.parentesco),
          fecha_nacimiento: r.fechaNacimiento.trim(),
          no_aplica: r.noAplica,
          observaciones: r.observaciones.trim() || null,
        }));

      const experienciaJson = form.experiencia
        .filter((r) => r.empresa.trim() || r.cargo.trim())
        .map((r) => ({
          empresa: r.empresa.trim(),
          lugar: r.lugar.trim(),
          cargo: r.cargo.trim(),
          duracion: r.duracion.trim(),
          fecha_retiro: r.fechaRetiro.trim(),
          motivo_retiro: r.motivoRetiro.trim(),
        }));

      const edadInt = parseOptionalInt(form.edad);
      const pesoN = normalizarPesoKg(form.peso);
      const estN = normalizarEstaturaM(form.estatura);
      if (pesoN.error || estN.error) {
        toast.error(pesoN.error ?? estN.error ?? 'Revisa peso y estatura.');
        setStep(5);
        setEnviando(false);
        return;
      }
      const peso = pesoN.valor;
      const est = estN.valor;

      const nombresLegado = nombresLegadoDesdeGaceta(
        { primerNombre: form.primerNombre, segundoNombre: form.segundoNombre },
        nombreCompleto || undefined,
      );
      const tokenRegistro = uuidV4();

      const insertPayload: Record<string, unknown> = {
        recruitment_need_id: needRowId,
        proyecto_modulo_id: need.proyecto_modulo_id,
        cargo_codigo: oficioElegido ? oficioElegido.codigo : need.cargo_codigo,
        cargo_nombre: oficioElegido ? oficioElegido.nombre : need.cargo_nombre,
        cargo_nivel: oficioElegido ? oficioElegido.nivel : need.cargo_nivel,
        tipo_vacante: oficioElegido ? tipoVacantePorNivel(oficioElegido.nivel) : need.tipo_vacante,
        nombre_completo: nombreCompleto || 'Postulante',
        nombres: nombresLegado,
        cargo: cargoEtiqueta,
        email: form.correo.trim() || null,
        telefono: form.celular.trim(),
        documento: form.cedula.trim(),
        cedula: form.cedula.trim(),
        celular: form.celular.trim(),
        rol_examen: need.tipo_vacante === 'empleado' ? 'empleado' : 'obrero',
        rol_buscado: cargoEtiqueta,
        respuestas_personalidad: [],
        respuestas_logica: [],
        estado: 'evaluacion_pendiente',
        estado_proceso: 'cv_completado',
        primer_nombre: form.primerNombre.trim() || null,
        segundo_nombre: form.segundoNombre.trim() || null,
        primer_apellido: form.primerApellido.trim() || null,
        segundo_apellido: form.segundoApellido.trim() || null,
        edad: edadInt,
        estado_civil: form.estadoCivil.trim() || null,
        lugar_nacimiento: form.lugarNacimiento.trim() || null,
        fecha_nacimiento_date: form.fechaNacimiento.trim() || null,
        fecha_nacimiento: form.fechaNacimiento.trim() || null,
        nacionalidad: form.nacionalidad.trim() || null,
        domicilio_declarado: form.direccion.trim() || null,
        direccion_habitacion: form.direccion.trim() || null,
        ciudad_estado: form.lugarNacimiento.trim() || null,
        zurdo: form.zurdo,
        ivss_inscrito: form.ivssInscrito,
        educacion_sabe_leer: form.sabeLeer,
        educacion_primaria: form.instruccionPrimaria,
        educacion_secundaria: form.instruccionSecundaria,
        educacion_tecnica: form.instruccionTecnica,
        educacion_superior: form.instruccionSuperior,
        profesion_actual: form.profesionActual.trim() || null,
        antecedentes_penales: antecedentesPenalesJson(form),
        examen_medico: form.examenMedico,
        salud_tipo_sangre: normalizarTipoSangre(form.tipoSangre) || null,
        salud_enfermedades: form.enfermedades.trim() || null,
        salud_incapacidades: form.incapacidades.trim() || null,
        grupo_sanguineo: normalizarTipoSangre(form.tipoSangre) || null,
        peso_kg: peso,
        estatura_m: est,
        talla_camisa: form.tallaCamisa.trim() || null,
        talla_pantalon: form.tallaPantalon.trim() || null,
        talla_bragas: form.tallaBragas.trim() || null,
        talla_botas: form.tallaBotas.trim() || null,
        familiares: familiaresJson,
        experiencia_previa: experienciaJson,
        foto_perfil_url: fotoPerfil || null,
        cedula_foto_url: fotoCedula || null,
        hoja_vida_obrero: hoja,
        token: tokenRegistro,
        token_registro: tokenRegistro,
      };

      // El cliente con cabecera x-invite-token permite leer de vuelta SOLO la fila recién creada (RLS por token).
      const { data: ins, error: insErr } = await createClientConInvitacion(tokenRegistro)
        .from('ci_empleados')
        .insert(insertPayload)
        .select('id')
        .single();

      if (insErr || !ins) {
        toast.error(mensajeErrorGuardadoPostulacion(insErr?.message));
        if ((insErr?.message ?? '').toLowerCase().includes('column')) {
          toast.info('Ejecuta en Supabase la migración 065_gaceta_postulacion_empleados_storage.sql y recarga el esquema.');
        }
        return;
      }

      // El contador de la solicitud lo recalcula el servidor al finalizar (/api/registro/finalizar).
      toast.success('Postulación registrada.');

      if (firma) {
        const resFirma = await fetch('/api/registro/subir-firma', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            empleadoId: ins.id,
            dataUrl: firma.dataUrl,
            eventId: firma.eventId,
            capturedAtIso: firma.capturedAtIso,
            cedula: form.cedula.trim(),
          }),
        });
        const bodyFirma = (await resFirma.json().catch(() => ({}))) as { error?: string };
        if (!resFirma.ok) {
          toast.error(bodyFirma.error ?? 'No se pudo almacenar la firma electrónica.', {
            description:
              'Tu hoja de vida quedó registrada. La empresa revisará el expediente.',
          });
        }
      }

      // Cierre en servidor: un expediente por cédula, evaluación solo si el enlace la exige,
      // entrada a la banca y aviso a RRHH.
      let empleadoFinalId = String(ins.id);
      let cedulaFinal = form.cedula.trim();
      let conEvaluacion = false;
      try {
        const fin = await fetch(apiUrl('/api/registro/finalizar'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            empleadoId: ins.id,
            cedula: form.cedula.trim(),
            sin: (sinEvaluacionProp ?? '').trim() || undefined,
          }),
        });
        const fj = (await fin.json().catch(() => ({}))) as {
          empleado_id?: string;
          cedula?: string;
          post_hv_url?: string | null;
          evaluacion_requerida?: boolean;
          error?: string;
        };
        if (fin.ok) {
          if (fj.empleado_id) empleadoFinalId = fj.empleado_id;
          if (fj.cedula) cedulaFinal = fj.cedula;
          conEvaluacion = Boolean(fj.evaluacion_requerida && fj.post_hv_url);
          if (conEvaluacion && fj.post_hv_url && typeof window !== 'undefined') {
            window.sessionStorage.setItem(
              `registro-examen-${empleadoFinalId}`,
              JSON.stringify({
                examUrl: fj.post_hv_url,
                nombre: nombreCompleto || 'Postulante',
                whatsapp: form.celular.trim(),
                autoRedirect: true,
              }),
            );
          }
        } else if (fj.error) {
          toast.message(fj.error);
        }
      } catch {
        /* sin bloquear éxito de postulación */
      }

      router.push(
        `/registro/exito?empleadoId=${encodeURIComponent(empleadoFinalId)}&cedula=${encodeURIComponent(cedulaFinal)}&ev=${conEvaluacion ? '1' : '0'}`,
      );
    } finally {
      setEnviando(false);
    }
  }

  if (metaPhase === 'loading') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#0A0A0F] px-4">
        <p className="text-sm text-zinc-400">Cargando vacante…</p>
      </div>
    );
  }

  if (metaPhase === 'error') {
    return (
      <div className="min-h-screen bg-[#0A0A0F] px-4 py-12 text-zinc-100">
        <div className="mx-auto max-w-md rounded-2xl border border-red-500/25 bg-red-950/20 p-6">
          <h1 className="text-lg font-bold text-white">No disponible</h1>
          <p className="mt-2 text-sm text-red-200/90">{metaError}</p>
          <Link href="/" className="mt-6 inline-block text-sm font-semibold text-[#FF9500] hover:underline">
            Ir al inicio
          </Link>
        </div>
      </div>
    );
  }

  if (metaPhase === 'closed') {
    return (
      <div className="min-h-screen bg-[#0A0A0F] px-4 py-12 text-zinc-100">
        <div className="mx-auto max-w-md rounded-2xl border border-amber-500/30 bg-amber-950/20 p-6">
          <h1 className="text-lg font-bold text-white">Vacante cerrada</h1>
          <p className="mt-2 text-sm text-amber-100/90">Las plazas de esta solicitud ya se cubrieron. Si la empresa te llamó, pídele un enlace nuevo.</p>
          <Link href="/" className="mt-6 inline-block text-sm font-semibold text-[#FF9500] hover:underline">
            Ir al inicio
          </Link>
        </div>
      </div>
    );
  }

  if (captacionMode && need?.examen_primero) {
    return (
      <RegistroExamenPrimero
        captacionToken={captacionToken}
        cargo={cargoEtiqueta}
        proyectoNombre={proyectoNombre}
      />
    );
  }

  return (
    <div className="registro-campos min-h-screen bg-[#0A0A0F] pb-24 pt-8 text-zinc-100">
      <div className="mx-auto max-w-lg px-4">
        <header className="rounded-2xl border border-[#FF9500]/25 bg-gradient-to-br from-[#FF9500]/10 to-transparent p-5 shadow-lg shadow-black/40">
          <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#FFD60A]/90">Hoja de vida</p>
          <h1 className="mt-2 text-xl font-bold leading-snug text-white">
            {sinOficioFijo ? 'Registro de personal de obra' : `Postulación para: ${cargoEtiqueta}`}
          </h1>
          {proyectoNombre ? (
            <p className="mt-2 text-sm text-zinc-300">
              Obra: <span className="font-semibold text-white">{proyectoNombre}</span>
            </p>
          ) : null}
        </header>

        <nav className="mt-6 flex gap-1 overflow-x-auto pb-1" aria-label="Pasos">
          {STEP_LABELS.map((t, i) => (
            <button
              key={t}
              type="button"
              onClick={() => setStep(i)}
              className={`shrink-0 rounded-lg px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wide transition ${
                step === i
                  ? 'bg-[#FF9500] text-black'
                  : 'bg-white/5 text-zinc-500 hover:bg-white/10 hover:text-zinc-300'
              }`}
            >
              {i + 1}. {t}
            </button>
          ))}
        </nav>

        <div className="mt-6 rounded-2xl border border-white/10 bg-white/[0.03] p-5 backdrop-blur-xl">
          {step === 0 && (
            <div className="space-y-4">
              <h2 className="text-sm font-bold text-white">1. Trabajador — datos personales</h2>
              {sinOficioFijo ? (
                <div>
                  <label className={labelClass}>Tu oficio *</label>
                  <select
                    className={inputClass}
                    value={oficioCodigo}
                    onChange={(e) => setOficioCodigo(e.target.value)}
                  >
                    <option value="" className="bg-zinc-900 text-white">Elige tu oficio…</option>
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((nivel) => (
                      <optgroup key={nivel} label={`Nivel ${nivel}`} className="bg-zinc-900 text-zinc-300">
                        {CARGOS_OBREROS.filter((c) => c.nivel === nivel).map((c) => (
                          <option key={c.codigo} value={c.codigo} className="bg-zinc-900 text-white">
                            {c.codigo.replace('.', ',')} · {c.nombre}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                  <p className="mt-1 text-[11px] leading-relaxed text-zinc-500">
                    Elige el oficio para el que te llamaron. La empresa lo confirma antes de hacer tu contrato.
                  </p>
                </div>
              ) : null}
              <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                <div>
                  <label className={labelClass}>Primer nombre *</label>
                  <input className={inputClass} value={form.primerNombre} onChange={(e) => setF('primerNombre', e.target.value)} />
                </div>
                <div>
                  <label className={labelClass}>Segundo nombre</label>
                  <input className={inputClass} value={form.segundoNombre} onChange={(e) => setF('segundoNombre', e.target.value)} />
                </div>
                <div>
                  <label className={labelClass}>Primer apellido *</label>
                  <input className={inputClass} value={form.primerApellido} onChange={(e) => setF('primerApellido', e.target.value)} />
                </div>
                <div>
                  <label className={labelClass}>Segundo apellido</label>
                  <input
                    className={inputClass}
                    value={form.segundoApellido}
                    onChange={(e) => setF('segundoApellido', e.target.value)}
                  />
                </div>
              </div>
              <div>
                <label className={labelClass}>Cédula *</label>
                <div className="mt-1 flex min-w-0 max-w-full gap-2">
                  <select
                    className={`${inputCompactClass} w-[4.5rem]`}
                    value={parseCedulaHv(form.cedula).letra}
                    onChange={(e) => {
                      const letra = e.target.value as LetraCedulaHv;
                      const { numero } = parseCedulaHv(form.cedula);
                      setForm((prev) => ({
                        ...prev,
                        cedula: composeCedulaHv(letra, numero),
                        nacionalidad:
                          letra === 'V' && (!prev.nacionalidad || prev.nacionalidad === 'Venezolana')
                            ? 'Venezolana'
                            : prev.nacionalidad,
                      }));
                    }}
                    aria-label="Tipo de cédula"
                  >
                    <option value="V" className="bg-zinc-900">
                      V
                    </option>
                    <option value="E" className="bg-zinc-900">
                      E
                    </option>
                  </select>
                  <input
                    className={inputFlexClass}
                    inputMode="numeric"
                    value={parseCedulaHv(form.cedula).numero}
                    onChange={(e) => {
                      const { letra } = parseCedulaHv(form.cedula);
                      setF('cedula', composeCedulaHv(letra, e.target.value));
                    }}
                    placeholder="Número"
                    aria-label="Número de cédula"
                  />
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                <div>
                  <label className={labelClass}>Fecha de nacimiento *</label>
                  <input
                    type="date"
                    className={inputClass}
                    style={{ colorScheme: 'dark' }}
                    value={form.fechaNacimiento}
                    onChange={(e) => {
                      const fecha = e.target.value;
                      setForm((prev) => ({
                        ...prev,
                        fechaNacimiento: fecha,
                        edad: edadDesdeFechaNacimiento(fecha),
                      }));
                    }}
                  />
                </div>
                <div>
                  <label className={labelClass}>Edad (años)</label>
                  <input
                    className={`${inputClass} cursor-not-allowed text-zinc-300`}
                    inputMode="numeric"
                    value={form.edad}
                    readOnly
                    tabIndex={-1}
                    aria-label="Edad calculada desde la fecha de nacimiento"
                  />
                </div>
                <div>
                  <label className={labelClass}>Estado civil</label>
                  <select className={inputClass} value={form.estadoCivil} onChange={(e) => setF('estadoCivil', e.target.value)}>
                    <option value="" className="bg-zinc-900">
                      Elige…
                    </option>
                    {ESTADOS_CIVILES_HV.map((ec) => (
                      <option key={ec} value={ec} className="bg-zinc-900">
                        {ec}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelClass}>Nacionalidad</label>
                  <select className={inputClass} value={form.nacionalidad} onChange={(e) => setF('nacionalidad', e.target.value)}>
                    <option value="" className="bg-zinc-900">
                      Elige…
                    </option>
                    {NACIONALIDADES_HV.map((n) => (
                      <option key={n} value={n} className="bg-zinc-900">
                        {n}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelClass}>País de nacimiento</label>
                  <select
                    className={inputClass}
                    value={form.paisNacimiento}
                    onChange={(e) => {
                      const pais = e.target.value;
                      setForm((prev) => ({
                        ...prev,
                        paisNacimiento: pais,
                        lugarNacimiento:
                          pais === 'Venezuela' &&
                          ESTADOS_VE_HV.includes(prev.lugarNacimiento as (typeof ESTADOS_VE_HV)[number])
                            ? prev.lugarNacimiento
                            : pais === 'Venezuela'
                              ? ''
                              : prev.lugarNacimiento,
                      }));
                    }}
                  >
                    {PAISES_NACIMIENTO_HV.map((p) => (
                      <option key={p} value={p} className="bg-zinc-900">
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelClass}>Lugar de nacimiento</label>
                  {form.paisNacimiento === 'Venezuela' || !form.paisNacimiento ? (
                    <select
                      className={inputClass}
                      value={form.lugarNacimiento}
                      onChange={(e) => setF('lugarNacimiento', e.target.value)}
                    >
                      <option value="" className="bg-zinc-900">
                        Elige el estado…
                      </option>
                      {ESTADOS_VE_HV.map((est) => (
                        <option key={est} value={est} className="bg-zinc-900">
                          {est}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      className={inputClass}
                      value={form.lugarNacimiento}
                      onChange={(e) => setF('lugarNacimiento', e.target.value)}
                      placeholder="Ciudad o región"
                    />
                  )}
                </div>
              </div>
              <div>
                <label className={labelClass}>Dirección / domicilio *</label>
                <textarea className={`${inputClass} resize-y`} rows={3} value={form.direccion} onChange={(e) => setF('direccion', e.target.value)} />
              </div>
              <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                <div>
                  <label className={labelClass}>Celular *</label>
                  <div className="mt-1 flex min-w-0 max-w-full gap-2">
                    <select
                      className={`${inputCompactClass} w-[6.25rem]`}
                      value={parseCelularVe(form.celular).prefijo}
                      onChange={(e) => {
                        const { numero } = parseCelularVe(form.celular);
                        setF('celular', composeCelularVe(e.target.value, numero));
                      }}
                      aria-label="Prefijo celular Venezuela"
                    >
                      {PREFIJOS_CELULAR_VE.map((p) => (
                        <option key={p} value={p} className="bg-zinc-900">
                          {p}
                        </option>
                      ))}
                    </select>
                    <input
                      className={inputFlexClass}
                      inputMode="numeric"
                      value={parseCelularVe(form.celular).numero}
                      onChange={(e) => {
                        const { prefijo } = parseCelularVe(form.celular);
                        setF('celular', celularDesdeEntrada(prefijo, e.target.value));
                      }}
                      placeholder="1234567"
                      aria-label="Número de celular"
                    />
                  </div>
                </div>
                <div>
                  <label className={labelClass}>Teléfono de habitación</label>
                  <input
                    className={inputClass}
                    inputMode="tel"
                    value={form.telHabitacion}
                    onChange={(e) => setF('telHabitacion', e.target.value)}
                    placeholder="0212-5551234"
                    aria-label="Teléfono de habitación"
                  />
                </div>
              </div>
              <div>
                <label className={labelClass}>Correo (opcional)</label>
                <input
                  type="email"
                  className={inputClass}
                  value={form.correo}
                  onChange={(e) => setF('correo', e.target.value)}
                />
              </div>
              <label className="flex cursor-pointer items-center gap-2 text-sm text-zinc-300">
                <input type="checkbox" checked={form.zurdo} onChange={(e) => setF('zurdo', e.target.checked)} className="rounded border-white/20" />
                Zurdo
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-sm text-zinc-300">
                <input
                  type="checkbox"
                  checked={form.ivssInscrito}
                  onChange={(e) => setF('ivssInscrito', e.target.checked)}
                  className="rounded border-white/20"
                />
                Inscrito en el IVSS
              </label>
              <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                <div>
                  <label className={labelClass}>Clase de visa</label>
                  <input className={inputClass} value={form.visaClase} onChange={(e) => setF('visaClase', e.target.value)} placeholder="Si no aplica, en blanco" />
                </div>
                <div>
                  <label className={labelClass}>Validez hasta</label>
                  <input
                    type="date"
                    className={inputClass}
                    style={{ colorScheme: 'dark' }}
                    value={form.visaValidezHasta}
                    onChange={(e) => setF('visaValidezHasta', e.target.value)}
                  />
                </div>
              </div>
              <CampoFotoFrente
                labelClass={labelClass}
                file={form.fotoPerfilFile}
                onFile={(f) => setF('fotoPerfilFile', f)}
              />
              <div>
                <label className={labelClass}>Foto de cédula *</label>
                <input
                  type="file"
                  accept="image/*"
                  className="mt-1 text-xs text-zinc-400 file:mr-3 file:rounded-lg file:border-0 file:bg-white/10 file:px-3 file:py-1.5 file:text-zinc-200"
                  onChange={(e) => setF('fotoCedulaFile', e.target.files?.[0] ?? null)}
                />
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4">
              <h2 className="text-sm font-bold text-white">2. Conducta — antecedentes penales</h2>
              <div>
                <p className={labelClass}>Antecedentes penales *</p>
                <div className="mt-2 flex flex-wrap gap-3 text-sm">
                  {(['no', 'si'] as const).map((v) => (
                    <label key={v} className="flex items-center gap-2 text-zinc-300">
                      <input
                        type="radio"
                        name="pen"
                        checked={form.antecedentes.tiene === v}
                        onChange={() => setForm((p) => ({ ...p, antecedentes: { ...p.antecedentes, tiene: v } }))}
                      />
                      {v === 'si' ? 'Sí' : 'No'}
                    </label>
                  ))}
                </div>
              </div>
              <div>
                <label className={labelClass}>Expedido por</label>
                <input
                  className={inputClass}
                  value={form.antecedentes.expedidoPor}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, antecedentes: { ...p.antecedentes, expedidoPor: e.target.value } }))
                  }
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                <div>
                  <label className={labelClass}>Lugar</label>
                  <input
                    className={inputClass}
                    value={form.antecedentes.lugar}
                    onChange={(e) => setForm((p) => ({ ...p, antecedentes: { ...p.antecedentes, lugar: e.target.value } }))}
                  />
                </div>
                <div>
                  <label className={labelClass}>Fecha</label>
                  <input
                    type="date"
                    className={inputClass}
                    style={{ colorScheme: 'dark' }}
                    value={form.antecedentes.fechaExpedicion}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, antecedentes: { ...p.antecedentes, fechaExpedicion: e.target.value } }))
                    }
                  />
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <h2 className="text-sm font-bold text-white">3. Educación</h2>
              <label className="flex items-center gap-2 text-sm text-zinc-300">
                <input type="checkbox" checked={form.sabeLeer} onChange={(e) => setF('sabeLeer', e.target.checked)} />
                Sabe leer y escribir
              </label>
              {(
                [
                  ['instruccionPrimaria', 'Instrucción primaria'],
                  ['instruccionSecundaria', 'Instrucción secundaria'],
                  ['instruccionTecnica', 'Técnica'],
                  ['instruccionSuperior', 'Superior'],
                ] as const
              ).map(([k, lab]) => (
                <label key={k} className="flex items-center gap-2 text-sm text-zinc-300">
                  <input type="checkbox" checked={form[k]} onChange={(e) => setF(k, e.target.checked)} />
                  {lab}
                </label>
              ))}
              <div>
                <label className={labelClass}>Profesión u oficio actual</label>
                <input className={inputClass} value={form.profesionActual} onChange={(e) => setF('profesionActual', e.target.value)} />
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <h2 className="text-sm font-bold text-white">4. Sindicato — actividad gremial</h2>
              <div>
                <label className={labelClass}>Federación sindical</label>
                <input
                  className={inputClass}
                  value={form.sindicatoFederacion}
                  onChange={(e) => setF('sindicatoFederacion', e.target.value)}
                  placeholder="Si no aplica, en blanco"
                />
              </div>
              <div>
                <label className={labelClass}>Gremio o asociación a la que pertenece</label>
                <input
                  className={inputClass}
                  value={form.sindicatoOrganizacion}
                  onChange={(e) => setF('sindicatoOrganizacion', e.target.value)}
                  placeholder="Si no aplica, en blanco"
                />
              </div>
              <div>
                <label className={labelClass}>Cargo que ejerce</label>
                <input className={inputClass} value={form.sindicatoCargo} onChange={(e) => setF('sindicatoCargo', e.target.value)} placeholder="Si no aplica, en blanco" />
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-4">
              <h2 className="text-sm font-bold text-white">5. Salud</h2>
              <label className="flex items-center gap-2 text-sm text-zinc-300">
                <input type="checkbox" checked={form.examenMedico} onChange={(e) => setF('examenMedico', e.target.checked)} />
                Examen médico previo (sí)
              </label>
              <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                <div>
                  <label className={labelClass}>Efectuado por</label>
                  <input className={inputClass} value={form.examenMedicoEfectuadoPor} onChange={(e) => setF('examenMedicoEfectuadoPor', e.target.value)} />
                </div>
                <div>
                  <label className={labelClass}>Fecha del examen médico</label>
                  <input
                    type="date"
                    className={inputClass}
                    style={{ colorScheme: 'dark' }}
                    value={form.examenMedicoFecha}
                    onChange={(e) => setF('examenMedicoFecha', e.target.value)}
                  />
                </div>
              </div>
              <div>
                <label className={labelClass} htmlFor="registro-tipo-sangre">Tipo de sangre</label>
                <select
                  id="registro-tipo-sangre"
                  className={inputClass}
                  value={valorSelectTipoSangre(form.tipoSangre)}
                  onChange={(e) => setF('tipoSangre', e.target.value)}
                >
                  <option value="" className="bg-zinc-900">Elige…</option>
                  {OPCIONES_TIPO_SANGRE.map((o) => (
                    <option key={o.valor} value={o.valor} className="bg-zinc-900">
                      {o.etiqueta}
                    </option>
                  ))}
                  {!esTipoSangreConocido(form.tipoSangre) ? (
                    <option value={form.tipoSangre} className="bg-zinc-900">
                      {form.tipoSangre}
                    </option>
                  ) : null}
                </select>
              </div>
              <div>
                <label className={labelClass}>Enfermedades padecidas</label>
                <textarea className={`${inputClass} resize-y`} rows={2} value={form.enfermedades} onChange={(e) => setF('enfermedades', e.target.value)} />
              </div>
              <div>
                <label className={labelClass}>Incapacidades físicas o funcionales</label>
                <textarea className={`${inputClass} resize-y`} rows={2} value={form.incapacidades} onChange={(e) => setF('incapacidades', e.target.value)} />
              </div>
            </div>
          )}

          {step === 5 && (
            <div className="space-y-4">
              <h2 className="text-sm font-bold text-white">6. Medidas</h2>
              <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                <div>
                  <label className={labelClass}>Peso (kg)</label>
                  <input className={inputClass} inputMode="decimal" placeholder="Ej. 72" value={form.peso} onChange={(e) => setF('peso', e.target.value)} />
                </div>
                <div>
                  <label className={labelClass}>Estatura (m)</label>
                  <input className={inputClass} inputMode="decimal" placeholder="Ej. 1,70" value={form.estatura} onChange={(e) => setF('estatura', e.target.value)} />
                  <p className="mt-1 text-[11px] leading-relaxed text-zinc-500">En metros (1,70) o en centímetros (170).</p>
                </div>
                {(
                  [
                    ['tallaBragas', 'Talla braga'],
                    ['tallaCamisa', 'Talla camisa'],
                    ['tallaPantalon', 'Talla pantalón'],
                    ['tallaBotas', 'Medidas / Nº botas'],
                  ] as const
                ).map(([k, lab]) => (
                  <div key={k}>
                    <label className={labelClass}>{lab}</label>
                    <input className={inputClass} value={form[k]} onChange={(e) => setF(k, e.target.value)} />
                  </div>
                ))}
              </div>
              <div>
                <label className={labelClass}>Observaciones</label>
                <textarea
                  className={`${inputClass} resize-y`}
                  rows={2}
                  value={form.medidasObservaciones}
                  onChange={(e) => setF('medidasObservaciones', e.target.value)}
                />
              </div>
            </div>
          )}

          {step === 6 && (
            <div className="space-y-4">
              <h2 className="text-sm font-bold text-white">7. Familiares (hasta 5)</h2>
              {form.familiares.map((row, idx) => (
                <div key={idx} className="rounded-xl border border-white/10 bg-black/20 p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase text-[#FFD60A]/80">Familiar {idx + 1}</span>
                    {!captacionMode && form.familiares.length > 1 ? (
                      <button
                        type="button"
                        onClick={() =>
                          setForm((p) => ({
                            ...p,
                            familiares: p.familiares.filter((_, i) => i !== idx),
                          }))
                        }
                        className="text-red-400 hover:text-red-300"
                        aria-label="Quitar"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    ) : null}
                  </div>
                  <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                    <input
                      placeholder="Nombre"
                      className={inputClass}
                      value={row.nombre}
                      onChange={(e) => {
                        const v = e.target.value;
                        setForm((p) => ({
                          ...p,
                          familiares: p.familiares.map((r, i) => (i === idx ? { ...r, nombre: v } : r)),
                        }));
                      }}
                    />
                    <input
                      placeholder="Apellido"
                      className={inputClass}
                      value={row.apellido}
                      onChange={(e) => {
                        const v = e.target.value;
                        setForm((p) => ({
                          ...p,
                          familiares: p.familiares.map((r, i) => (i === idx ? { ...r, apellido: v } : r)),
                        }));
                      }}
                    />
                    <CampoParentesco
                      inputClassName={inputClass}
                      optionClassName="bg-zinc-900"
                      value={row.parentesco}
                      onChange={(v) =>
                        setForm((p) => ({
                          ...p,
                          familiares: p.familiares.map((r, i) => (i === idx ? { ...r, parentesco: v } : r)),
                        }))
                      }
                    />
                    <input
                      type="date"
                      style={{ colorScheme: 'dark' }}
                      className={inputClass}
                      value={row.fechaNacimiento}
                      onChange={(e) => {
                        const v = e.target.value;
                        setForm((p) => ({
                          ...p,
                          familiares: p.familiares.map((r, i) => (i === idx ? { ...r, fechaNacimiento: v } : r)),
                        }));
                      }}
                    />
                  </div>
                  <label className="mt-2 flex items-center gap-2 text-xs text-zinc-400">
                    <input
                      type="checkbox"
                      checked={row.noAplica}
                      onChange={(e) => {
                        const v = e.target.checked;
                        setForm((p) => ({
                          ...p,
                          familiares: p.familiares.map((r, i) => (i === idx ? { ...r, noAplica: v } : r)),
                        }));
                      }}
                    />
                    No aplica / no informa
                  </label>
                  <div className="mt-2">
                    <label className={labelClass}>Observaciones</label>
                    <textarea
                      className={`${inputClass} resize-y mt-1`}
                      rows={2}
                      value={row.observaciones}
                      onChange={(e) => {
                        const v = e.target.value;
                        setForm((p) => ({
                          ...p,
                          familiares: p.familiares.map((r, i) => (i === idx ? { ...r, observaciones: v } : r)),
                        }));
                      }}
                    />
                  </div>
                </div>
              ))}
              {!captacionMode && form.familiares.length < 12 ? (
                <button
                  type="button"
                  onClick={() => setForm((p) => ({ ...p, familiares: [...p.familiares, emptyFamiliarPostulacion()] }))}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-white/20 py-2.5 text-xs font-semibold text-zinc-400 hover:border-[#FF9500]/40 hover:text-[#FFD60A]"
                >
                  <Plus className="h-4 w-4" /> Añadir familiar
                </button>
              ) : null}
            </div>
          )}

          {step === 7 && (
            <div className="space-y-4">
              <h2 className="text-sm font-bold text-white">8. Trabajos previos (dos empleos anteriores)</h2>
              {form.experiencia.map((row, idx) => (
                <div key={idx} className="rounded-xl border border-white/10 bg-black/20 p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase text-[#FFD60A]/80">Experiencia {idx + 1}</span>
                    {!captacionMode && form.experiencia.length > 1 ? (
                      <button
                        type="button"
                        onClick={() =>
                          setForm((p) => ({
                            ...p,
                            experiencia: p.experiencia.filter((_, i) => i !== idx),
                          }))
                        }
                        className="text-red-400 hover:text-red-300"
                        aria-label="Quitar"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    ) : null}
                  </div>
                  <div className="grid gap-2">
                    <input
                      placeholder="Patrono"
                      className={inputClass}
                      value={row.empresa}
                      onChange={(e) => {
                        const v = e.target.value;
                        setForm((p) => ({
                          ...p,
                          experiencia: p.experiencia.map((r, i) => (i === idx ? { ...r, empresa: v } : r)),
                        }));
                      }}
                    />
                    <input
                      placeholder="Lugar"
                      className={inputClass}
                      value={row.lugar}
                      onChange={(e) => {
                        const v = e.target.value;
                        setForm((p) => ({
                          ...p,
                          experiencia: p.experiencia.map((r, i) => (i === idx ? { ...r, lugar: v } : r)),
                        }));
                      }}
                    />
                    <input
                      placeholder="Oficio o cargo"
                      className={inputClass}
                      value={row.cargo}
                      onChange={(e) => {
                        const v = e.target.value;
                        setForm((p) => ({
                          ...p,
                          experiencia: p.experiencia.map((r, i) => (i === idx ? { ...r, cargo: v } : r)),
                        }));
                      }}
                    />
                    <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                      <input
                        placeholder="Duración"
                        className={inputClass}
                        value={row.duracion}
                        onChange={(e) => {
                          const v = e.target.value;
                          setForm((p) => ({
                            ...p,
                            experiencia: p.experiencia.map((r, i) => (i === idx ? { ...r, duracion: v } : r)),
                          }));
                        }}
                      />
                      <input
                        type="date"
                        style={{ colorScheme: 'dark' }}
                        className={inputClass}
                        value={row.fechaRetiro}
                        onChange={(e) => {
                          const v = e.target.value;
                          setForm((p) => ({
                            ...p,
                            experiencia: p.experiencia.map((r, i) => (i === idx ? { ...r, fechaRetiro: v } : r)),
                          }));
                        }}
                      />
                    </div>
                    <input
                      placeholder="Motivo del retiro"
                      className={inputClass}
                      value={row.motivoRetiro}
                      onChange={(e) => {
                        const v = e.target.value;
                        setForm((p) => ({
                          ...p,
                          experiencia: p.experiencia.map((r, i) => (i === idx ? { ...r, motivoRetiro: v } : r)),
                        }));
                      }}
                    />
                  </div>
                </div>
              ))}
              {!captacionMode ? (
                <button
                  type="button"
                  onClick={() => setForm((p) => ({ ...p, experiencia: [...p.experiencia, emptyExperienciaPostulacion()] }))}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-white/20 py-2.5 text-xs font-semibold text-zinc-400 hover:border-[#FF9500]/40 hover:text-[#FFD60A]"
                >
                  <Plus className="h-4 w-4" /> Añadir experiencia
                </button>
              ) : null}
            </div>
          )}

          {step === 8 && !captacionMode && (
            <div className="space-y-3">
              <h2 className="text-sm font-bold text-white">Firma digital (planilla legal)</h2>
              <p className="text-xs text-zinc-500">
                Tu firma quedará en la planilla impresa con trazabilidad; en papel podrás completar firma manuscrita y huella
                según LOTTT y normativa sectorial.
              </p>
              <FirmaDigital value={firma} onChange={setFirma} disabled={enviando} />
            </div>
          )}
        </div>

        <div className="mt-6 flex flex-wrap gap-2">
          {step > 0 ? (
            <button
              type="button"
              onClick={() => setStep((s) => Math.max(0, s - 1))}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-sm font-semibold text-zinc-200 min-[400px]:flex-none"
            >
              <ChevronLeft className="h-4 w-4" /> Atrás
            </button>
          ) : (
            <span className="flex-1 min-[400px]:flex-none" />
          )}
          {step < lastStepIndex ? (
            <button
              type="button"
              onClick={() => {
                const err = validarPaso(step);
                if (err) {
                  toast.error(err);
                  return;
                }
                setStep((s) => s + 1);
              }}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#FF9500] to-orange-700 px-4 py-3 text-sm font-bold text-black min-[400px]:flex-none"
            >
              Siguiente <ChevronRight className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              disabled={enviando}
              onClick={() => void onSubmit()}
              className="inline-flex flex-1 items-center justify-center rounded-xl bg-gradient-to-r from-[#FF9500] to-orange-700 px-4 py-3 text-sm font-bold text-black disabled:opacity-50 min-[400px]:flex-[2]"
            >
              {enviando ? 'Enviando…' : 'Finalizar postulación y enviar a revisión'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
