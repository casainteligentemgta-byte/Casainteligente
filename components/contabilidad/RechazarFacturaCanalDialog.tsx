'use client';

import { useEffect, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

export type RechazarFacturaCanalOpciones = {
  avisarComprador: boolean;
  motivo: string;
};

export type RechazarFacturaCanalVariante = 'general' | 'duplicado';

/**
 * Confirmación de «Rechazar» / «Rechazar duplicado» en la lista del canal.
 * La casilla «Avisar al comprador» viene desmarcada: solo si se marca, el bot
 * le escribe a quien mandó la foto.
 */
export default function RechazarFacturaCanalDialog({
  open,
  facturaLabel,
  compradorLabel,
  enviando,
  variante = 'general',
  onCancel,
  onConfirm,
}: {
  open: boolean;
  facturaLabel?: string | null;
  compradorLabel?: string | null;
  enviando?: boolean;
  variante?: RechazarFacturaCanalVariante;
  onCancel: () => void;
  onConfirm: (opts: RechazarFacturaCanalOpciones) => void;
}) {
  const esDuplicado = variante === 'duplicado';
  const [avisar, setAvisar] = useState(false);
  const [motivo, setMotivo] = useState('');

  useEffect(() => {
    if (open) {
      setAvisar(false);
      setMotivo(esDuplicado ? 'Documento duplicado' : '');
    }
  }, [open, esDuplicado]);

  return (
    <Dialog open={open} onOpenChange={(v) => (!v ? onCancel() : undefined)}>
      <DialogContent className="border-amber-500/25 bg-[#0c1018] sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-base text-white">
            {esDuplicado ? '¿Rechazar este duplicado?' : '¿Rechazar esta factura?'}
          </DialogTitle>
          <DialogDescription className="text-zinc-400">
            {esDuplicado
              ? 'No se registrará en compras ni se tocará el inventario. Quedará marcado como duplicado.'
              : 'No se registrará en compras.'}
            {facturaLabel ? ` ${facturaLabel}` : ''}
          </DialogDescription>
        </DialogHeader>

        <label className="flex items-start gap-2 text-sm text-zinc-200 cursor-pointer">
          <input
            type="checkbox"
            className="mt-1 h-4 w-4"
            checked={avisar}
            onChange={(e) => setAvisar(e.target.checked)}
          />
          <span>
            Avisar al comprador por Telegram
            {compradorLabel ? ` (${compradorLabel})` : ''}
            <span className="block text-xs text-zinc-500">
              Le dice qué foto fue (fecha y hora) y le pide reenviarla.
            </span>
          </span>
        </label>

        {avisar || esDuplicado ? (
          <textarea
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            maxLength={300}
            rows={2}
            placeholder={
              esDuplicado
                ? 'Motivo (queda en el registro), p. ej. misma factura enviada dos veces'
                : 'Motivo (opcional), p. ej. foto borrosa'
            }
            className="w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500"
          />
        ) : null}

        <DialogFooter className="gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={enviando}
            className="rounded-lg border border-white/10 text-xs px-3 py-2 text-zinc-300 hover:bg-white/5"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => onConfirm({ avisarComprador: avisar, motivo })}
            disabled={enviando}
            className="rounded-lg bg-amber-500 text-black text-xs font-semibold px-3 py-2 disabled:opacity-60"
          >
            {enviando ? 'Rechazando…' : esDuplicado ? 'Rechazar duplicado' : 'Rechazar'}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
