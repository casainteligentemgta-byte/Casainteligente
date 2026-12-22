import type { SupabaseClient } from '@supabase/supabase-js';
import { resolverSrcMediaRrhh } from '@/lib/storage/signedUrlRrhh';
import { firmaTrabajadorMetaDesdeRow, type FirmaTrabajadorPdfMeta } from '@/lib/talento/hojaVidaPdfLegal';
import type { HojaVidaObreroCompleta } from '@/lib/talento/hojaVidaObreroCompleta';

export async function firmaTrabajadorMetaResolviendo(
  admin: SupabaseClient,
  row: Record<string, unknown>,
): Promise<FirmaTrabajadorPdfMeta | undefined> {
  const meta = firmaTrabajadorMetaDesdeRow(row);
  if (!meta) return undefined;
  const src = await resolverSrcMediaRrhh(admin, meta.imageSrc);
  return { ...meta, imageSrc: src ?? '' };
}

/** Firma URLs de foto/cédula/firma para que react-pdf pueda descargarlas (buckets privados). */
export async function resolverMediosHojaLegalParaPdf(
  admin: SupabaseClient,
  row: Record<string, unknown>,
  completa: HojaVidaObreroCompleta,
): Promise<{ data: HojaVidaObreroCompleta; firmaTrabajador?: FirmaTrabajadorPdfMeta }> {
  const fotoUrl = (await resolverSrcMediaRrhh(admin, completa.datosPersonales.fotoUrl)) ?? '';
  const fotoCedulaUrl = (await resolverSrcMediaRrhh(admin, completa.datosPersonales.fotoCedulaUrl)) ?? '';
  return {
    data: {
      ...completa,
      datosPersonales: {
        ...completa.datosPersonales,
        fotoUrl,
        fotoCedulaUrl,
      },
    },
    firmaTrabajador: await firmaTrabajadorMetaResolviendo(admin, row),
  };
}
