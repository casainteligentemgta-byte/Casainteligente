'use client';

import { useCallback, useEffect, useState } from 'react';
import { FileArchive, FileSpreadsheet, FileText, MessageCircle, Mail } from 'lucide-react';
import { toast } from 'sonner';
import { apiUrl } from '@/lib/http/apiUrl';
import ComparacionPaquetePanel from '@/components/rrhh/ComparacionPaquetePanel';
import { Button } from '@/components/ui/button';
import type { ResumenNominaPeriodo } from '@/lib/nomina/resumenNominaPeriodo';

type ReciboFila = {
  id: string;
  estado: string;
  neto_usd: number;
  neto_ves: number;
  observacion_nota?: string | null;
  wa_me?: string | null;
  trabajador?: { nombre: string; cedula: string; email: string; whatsapp: string };
};

type Props = {
  periodoId: string | null;
  estadoPeriodo?: string | null;
};

function fmtUsd(n: number) {
  return Number(n || 0).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
}
function fmtVes(n: number) {
  return `Bs. ${Number(n || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

async function descargar(url: string, body: unknown, nombre: string) {
  const res = await fetch(apiUrl(url), {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const j = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(j.error ?? 'No se pudo descargar');
  }
  const blob = await res.blob();
  const href = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = href;
  a.download = nombre;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(href), 30_000);
}

export default function RecibosPeriodoPanel({ periodoId, estadoPeriodo }: Props) {
  const [recibos, setRecibos] = useState<ReciboFila[]>([]);
  const [resumen, setResumen] = useState<ResumenNominaPeriodo | null>(null);
  const [cargando, setCargando] = useState(false);
  const [sel, setSel] = useState<Record<string, boolean>>({});

  const cargar = useCallback(async () => {
    if (!periodoId) return;
    setCargando(true);
    try {
      const res = await fetch(apiUrl(`/api/rrhh/nomina/recibos?periodo_id=${encodeURIComponent(periodoId)}`), {
        credentials: 'include',
        cache: 'no-store',
      });
      const j = (await res.json()) as { recibos?: ReciboFila[]; resumen?: ResumenNominaPeriodo; error?: string; hint?: string };
      if (!res.ok) {
        if (res.status === 503) toast.message(j.hint ?? 'Migración 428 pendiente (recibos).');
        else toast.error(j.error ?? 'No se cargaron recibos.');
        return;
      }
      setRecibos(j.recibos ?? []);
      setResumen(j.resumen ?? null);
    } finally {
      setCargando(false);
    }
  }, [periodoId]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  async function generar() {
    if (!periodoId) return;
    const res = await fetch(apiUrl('/api/rrhh/nomina/recibos'), {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ periodo_id: periodoId }),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error((j as { error?: string }).error ?? 'No se generaron recibos.');
      return;
    }
    toast.success('Recibos generados.');
    await cargar();
  }

  async function enviar(canal: 'whatsapp' | 'email', ids: string[]) {
    if (!ids.length) {
      toast.error('Seleccione al menos un recibo.');
      return;
    }
    const res = await fetch(apiUrl('/api/rrhh/nomina/recibos/enviar'), {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        recibo_ids: ids,
        canal_whatsapp: canal === 'whatsapp',
        canal_email: canal === 'email',
        confirmar: true,
      }),
    });
    const j = (await res.json().catch(() => ({}))) as {
      error?: string;
      salidas?: Array<{ wa_me?: string | null }>;
    };
    if (!res.ok) {
      toast.error(j.error ?? 'No se preparó el envío.');
      return;
    }
    if (canal === 'whatsapp') {
      for (const s of j.salidas ?? []) {
        if (s.wa_me) window.open(s.wa_me, '_blank', 'noopener,noreferrer');
      }
      toast.success('Enlaces wa.me abiertos. Envíe cada uno a mano.');
    } else {
      toast.success('Correo solicitado (Resend si está configurado).');
    }
    await cargar();
  }

  const idsSel = recibos.filter((r) => sel[r.id]).map((r) => r.id);
  const aprobado = estadoPeriodo === 'aprobado' || estadoPeriodo === 'pagado';

  if (!periodoId) return null;

  return (
    <section className="mt-6 rounded-2xl border border-sky-500/20 bg-sky-950/15 p-5" data-nomina-recibos>
      <h3 className="text-sm font-bold uppercase tracking-wide text-sky-100">Recibos de pago</h3>
      <p className="mt-1 text-xs text-zinc-500">
        Se generan al aprobar la semana. WhatsApp y correo no salen solos: RRHH abre wa.me o pulsa correo por
        trabajador.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="outline" disabled={!aprobado || cargando} onClick={() => void generar()}>
          Generar recibos
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={!periodoId}
          onClick={() =>
            void descargar('/api/rrhh/nomina/recibos/excel', { periodo_id: periodoId }, 'resumen-nomina.xlsx').catch(
              (e) => toast.error(e.message),
            )
          }
        >
          <FileSpreadsheet className="mr-1 h-3.5 w-3.5" /> Excel
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={!periodoId}
          onClick={() =>
            void descargar('/api/rrhh/nomina/recibos/zip', { periodo_id: periodoId }, 'recibos.zip').catch((e) =>
              toast.error(e.message),
            )
          }
        >
          <FileArchive className="mr-1 h-3.5 w-3.5" /> ZIP
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => void enviar('whatsapp', idsSel.length ? idsSel : recibos.map((r) => r.id))}
        >
          <MessageCircle className="mr-1 h-3.5 w-3.5" /> wa.me (usted envía)
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => void enviar('email', idsSel.length ? idsSel : recibos.map((r) => r.id))}
        >
          <Mail className="mr-1 h-3.5 w-3.5" /> Correo (uno a uno)
        </Button>
      </div>

      {resumen ? (
        <div className="mt-4 grid gap-2 text-xs text-zinc-300 sm:grid-cols-4" data-nomina-resumen>
          <div>Asignaciones {fmtUsd(resumen.asignacionesUsd)}</div>
          <div>Deducciones {fmtUsd(resumen.deduccionesUsd)}</div>
          <div>Aportes patronales {fmtUsd(resumen.aportesPatronalesUsd)}</div>
          {resumen.pensionesPatronalUsd != null ? (
            <div>Pensiones 9% {fmtUsd(resumen.pensionesPatronalUsd)}</div>
          ) : null}
          {resumen.lopcymatPatronalUsd != null ? <div>LOPCYMAT {fmtUsd(resumen.lopcymatPatronalUsd)}</div> : null}
          <div className="font-semibold text-emerald-300">Neto {fmtUsd(resumen.netoUsd)}</div>
          <div>Asig. Bs {fmtVes(resumen.asignacionesVes)}</div>
          <div>Ded. Bs {fmtVes(resumen.deduccionesVes)}</div>
          <div>Patronal Bs {fmtVes(resumen.aportesPatronalesVes)}</div>
          <div className="font-semibold">Neto Bs {fmtVes(resumen.netoVes)}</div>
        </div>
      ) : null}

      {cargando ? (
        <p className="mt-3 text-sm text-zinc-500">Cargando recibos…</p>
      ) : recibos.length === 0 ? (
        <p className="mt-3 text-sm text-zinc-500">
          {aprobado ? 'Aún no hay recibos. Pulse Generar recibos.' : 'Apruebe la semana para emitir recibos.'}
        </p>
      ) : (
        <ul className="mt-4 space-y-2">
          {recibos.map((r) => (
            <li
              key={r.id}
              className="flex flex-wrap items-center gap-2 rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-sm"
            >
              <input
                type="checkbox"
                checked={Boolean(sel[r.id])}
                onChange={(e) => setSel((s) => ({ ...s, [r.id]: e.target.checked }))}
              />
              <span className="min-w-[10rem] font-medium text-white">
                {r.trabajador?.nombre || 'Trabajador'}
                <span className="ml-2 font-mono text-xs text-zinc-500">{r.trabajador?.cedula}</span>
              </span>
              <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] uppercase text-zinc-300">
                {r.estado}
              </span>
              <span className="font-mono text-xs text-emerald-300">{fmtUsd(r.neto_usd)}</span>
              {r.observacion_nota ? (
                <span className="text-[11px] text-amber-300">Obs: {r.observacion_nota}</span>
              ) : null}
              <a
                className="inline-flex items-center gap-1 text-xs text-sky-300 underline"
                href={apiUrl(`/api/rrhh/nomina/recibos/${r.id}/pdf`)}
                target="_blank"
                rel="noreferrer"
              >
                <FileText className="h-3 w-3" /> PDF
              </a>
              {r.wa_me ? (
                <a className="text-xs text-emerald-300 underline" href={r.wa_me} target="_blank" rel="noreferrer">
                  wa.me
                </a>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {periodoId ? (
        <div className="mt-3">
          <ComparacionPaquetePanel origen="obra" periodoId={periodoId} titulo="Recibos: beneficios por paquete y por convención / LOTTT" />
        </div>
      ) : null}
    </section>
  );
}
