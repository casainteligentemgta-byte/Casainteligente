'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  COLA_MEDICIONES_STORAGE_KEY,
  ColaMedicionesStorageError,
  contarPendientes,
  crearMedicionPendiente,
  crearSyncMedicionSupabase,
  escribirColaMediciones,
  filtrarColaPorObra,
  leerColaMediciones,
  quitarMedicionDeCola,
  syncMedicionMock,
  upsertMedicionEnCola,
  type MedicionPendiente,
  type NuevaMedicionInput,
  type SyncMedicionFn,
  type UpsertMedicionesClient,
} from '@/lib/control-obra/colaMedicionesOffline';

export type UseOfflineMedicionesOptions = {
  obraId?: string;
  storageKey?: string;
  /** Si true (default), no habla con la red: el sync es un no-op exitoso. */
  mock?: boolean;
  syncFn?: SyncMedicionFn;
  supabase?: UpsertMedicionesClient;
};

export type EstadoConexion = 'online' | 'offline';

function resolverSyncFn(options: UseOfflineMedicionesOptions): SyncMedicionFn {
  if (options.syncFn) return options.syncFn;
  if (options.mock === false && options.supabase) {
    return crearSyncMedicionSupabase(options.supabase);
  }
  return syncMedicionMock;
}

/**
 * Cola offline de mediciones diarias.
 * SSR-safe: no toca window/localStorage/navigator hasta el useEffect de hidratación.
 */
export function useOfflineMediciones(options: UseOfflineMedicionesOptions = {}) {
  const {
    obraId,
    storageKey = COLA_MEDICIONES_STORAGE_KEY,
    mock = true,
  } = options;

  const syncFnRef = useRef<SyncMedicionFn>(resolverSyncFn(options));
  syncFnRef.current = resolverSyncFn(options);

  const [online, setOnline] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [queue, setQueue] = useState<MedicionPendiente[]>([]);
  const [sincronizando, setSincronizando] = useState(false);

  useEffect(() => {
    setOnline(typeof navigator !== 'undefined' ? navigator.onLine : false);
    setQueue(leerColaMediciones(storageKey));
    setHydrated(true);

    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [storageKey]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      escribirColaMediciones(queue, storageKey);
    } catch (e) {
      if (!(e instanceof ColaMedicionesStorageError)) {
        console.error(e);
      }
    }
  }, [queue, hydrated, storageKey]);

  const queueObra = useMemo(() => filtrarColaPorObra(queue, obraId), [queue, obraId]);
  const pendingCount = useMemo(() => contarPendientes(queue, obraId), [queue, obraId]);

  const estadoConexion: EstadoConexion = online ? 'online' : 'offline';
  const etiquetaEstado =
    pendingCount > 0 ? `${pendingCount} pend.` : online ? 'Online' : 'Offline';

  const remove = useCallback((clientUuid: string) => {
    setQueue((prev) => quitarMedicionDeCola(prev, clientUuid));
  }, []);

  const syncOne = useCallback(async (item: MedicionPendiente): Promise<boolean> => {
    setQueue((prev) =>
      upsertMedicionEnCola(prev, { ...item, status: 'syncing', error: undefined }),
    );
    try {
      await syncFnRef.current(item);
      setQueue((prev) => quitarMedicionDeCola(prev, item.client_uuid));
      return true;
    } catch (e) {
      const message = e instanceof Error ? e.message : 'No se pudo sincronizar';
      setQueue((prev) =>
        upsertMedicionEnCola(prev, { ...item, status: 'error', error: message }),
      );
      return false;
    }
  }, []);

  const enqueue = useCallback((input: NuevaMedicionInput): MedicionPendiente => {
    const item = crearMedicionPendiente(input);
    setQueue((prev) => upsertMedicionEnCola(prev, item));
    if (typeof navigator !== 'undefined' && navigator.onLine) {
      queueMicrotask(() => {
        void syncOne(item);
      });
    }
    return item;
  }, [syncOne]);

  const retry = useCallback(
    async (clientUuid?: string) => {
      const objetivo = clientUuid
        ? queueObra.filter((item) => item.client_uuid === clientUuid)
        : queueObra.filter((item) => item.status === 'error' || item.status === 'pending');
      for (const item of objetivo) {
        await syncOne(item);
      }
    },
    [queueObra, syncOne],
  );

  const syncAll = useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    const pendientes = filtrarColaPorObra(leerColaMediciones(storageKey), obraId).filter(
      (item) => item.status === 'pending' || item.status === 'error',
    );
    if (pendientes.length === 0) return;

    setSincronizando(true);
    try {
      for (const item of pendientes) {
        await syncOne(item);
      }
    } finally {
      setSincronizando(false);
    }
  }, [obraId, storageKey, syncOne]);

  useEffect(() => {
    if (!hydrated || !online) return;
    void syncAll();
  }, [hydrated, online, syncAll]);

  return {
    online,
    estadoConexion,
    etiquetaEstado,
    pendingCount,
    queue: queueObra,
    sincronizando,
    hydrated,
    mock,
    enqueue,
    remove,
    retry,
    syncAll,
  };
}
