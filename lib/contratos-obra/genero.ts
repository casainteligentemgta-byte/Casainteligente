import {
  nacionalidadDesdeCedula,
  trabajadorFemeninoDesdeEstadoCivil,
} from '@/lib/talento/cedulaAuth';
import { nacionalidadRepresentanteSegunGenero } from '@/lib/talento/nacionalidadRepresentanteSegunGenero';
import type { SexoContrato } from '@/lib/contratos-obra/tipos';

export function esFemeninoContrato(opts: {
  sexo?: SexoContrato | '' | null;
  estadoCivil?: string | null;
}): boolean {
  if (opts.sexo === 'F') return true;
  if (opts.sexo === 'M') return false;
  return trabajadorFemeninoDesdeEstadoCivil(opts.estadoCivil);
}

export function articuloCiudadano(femenino: boolean): string {
  return femenino ? 'la ciudadana' : 'el ciudadano';
}

export function cargoDirectorGenero(cargoRaw: string | null | undefined, femenino: boolean): string {
  const t = (cargoRaw ?? '').trim();
  if (!t || /^director\(a\)$/i.test(t) || /^director\/a$/i.test(t)) {
    return femenino ? 'DIRECTORA' : 'DIRECTOR';
  }
  if (/^director$/i.test(t)) return femenino ? 'DIRECTORA' : 'DIRECTOR';
  if (/^directora$/i.test(t)) return 'DIRECTORA';
  return t.toUpperCase();
}

export function nacionalidadTrabajadorContrato(opts: {
  nacionalidad?: string | null;
  cedula?: string | null;
  femenino: boolean;
}): string {
  const raw = (opts.nacionalidad ?? '').trim();
  if (raw) {
    return nacionalidadRepresentanteSegunGenero(raw, opts.femenino);
  }
  return nacionalidadDesdeCedula(opts.cedula, opts.femenino) ?? (opts.femenino ? 'venezolana' : 'venezolano');
}
