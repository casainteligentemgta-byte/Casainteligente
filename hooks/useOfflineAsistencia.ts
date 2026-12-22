'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  COLA_ASISTENCIA_STORAGE_KEY,
  ColaAsistenciaStorageError,
  crearAsistenciaPendiente,
  escribirColaAsistencia,
  filtrarColaAsistenciaPorSitio,
  leerColaAsistencia,
  quitarAsistenciaDeCola,
  syncAsistenciaMock,
  upsertAsistenciaEnCola,
  type AsistenciaPendiente,
  type NuevaAsistenciaInput,
  type SyncAsistenciaFn,
} from '@/lib/rrhh/asistencia/colaAsistenciaOffline';

export type UseOfflineAsistenciaOptions = {
  obraId?: string;
  proyectoId?: string;
  fecha?: string;
  storageKey?: string;
  mock?: boolean;
  syncFn?: SyncAsistenciaFn;
};

export function useOfflineAsistencia(options: UseOfflineAsistenciaOptions = {}) {
  const {
    obraId,
    proyectoId,
    fecha,
    storageKey = COLA_ASISTENCIA_STORAGE_KEY,
    mock = false,
  } = options;

  const syncFnRef = useRef<SyncAsistenciaFn>(options.syncFn ?? syncAsistenciaMock);
  syncFnRef.current = options.syncFn ?? (mock ? syncAsistenciaMock : options.syncFn ?? syncAsistenciaMock);

  const [online, setOnline] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [queue, setQueue] = useState<AsistenciaPendiente[]>([]);
  const [sincronizando, setSincronizando] = useState(false);

  useEffect(() => {
    setOnline(typeof navigator !== 'undefined' ? navigator.onLine : false);
    setQueue(leerColaAsistencia(storageKey));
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
      escribirColaAsistencia(queue, storageKey);
    } catch (e) {
      if (!(e instanceof ColaAsistenciaStorageError)) console.error(e);
    }
  }, [queue, hydrated, storageKey]);

  const queueSitio = useMemo(
    () => filtrarColaAsistenciaPorSitio(queue, { obraId, proyectoId, fecha }),
    [queue, obraId, proyectoId, fecha],
  );
  const pendingCount = queueSitio.length;

  const syncOne = useCallback(async (item: AsistenciaPendiente): Promise<boolean> => {
    setQueue((prev) => upsertAsistenciaEnCola(prev, { ...item, status: 'syncing', error: undefined }));
    try {
      await syncFnRef.current(item);
      setQueue((prev) => quitarAsistenciaDeCola(prev, item.client_uuid));
      return true;
    } catch (e) {
      const message = e instanceof Error ? e.message : 'No se pudo sincronizar';
      setQueue((prev) => upsertAsistenciaEnCola(prev, { ...item, status: 'error', error: message }));
      return false;
    }
  }, []);

  const enqueue = useCallback(
    (input: NuevaAsistenciaInput): AsistenciaPendiente => {
      const item = crearAsistenciaPendiente(input);
      setQueue((prev) => upsertAsistenciaEnCola(prev, item));
      if (typeof navigator !== 'undefined' && navigator.onLine) {
        queueMicrotask(() => {
          void syncOne(item);
        });
      }
      return item;
    },
    [syncOne],
  );

  const retry = useCallback(
    async (clientUuid?: string) => {
      const objetivo = clientUuid
        ? queueSitio.filter((item) => item.client_uuid === clientUuid)
        : queueSitio.filter((item) => item.status === 'error' || item.status === 'pending');
      for (const item of objetivo) await syncOne(item);
    },
    [queueSitio, syncOne],
  );

  const syncAll = useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    const pendientes = filtrarColaAsistenciaPorSitio(leerColaAsistencia(storageKey), {
      obraId,
      proyectoId,
      fecha,
    }).filter((item) => item.status === 'pending' || item.status === 'error');
    if (pendientes.length === 0) return;
    setSincronizando(true);
    try {
      for (const item of pendientes) await syncOne(item);
    } finally {
      setSincronizando(false);
    }
  }, [fecha, obraId, proyectoId, storageKey, syncOne]);

  useEffect(() => {
    if (!hydrated || !online) return;
    void syncAll();
  }, [hydrated, online, syncAll]);

  const etiquetaEstado =
    pendingCount > 0 ? `${pendingCount} pend.` : online ? 'Online' : 'Offline';

  return {
    online,
    etiquetaEstado,
    pendingCount,
    queue: queueSitio,
    sincronizando,
    hydrated,
    mock,
    enqueue,
    retry,
    syncAll,
  };
}
