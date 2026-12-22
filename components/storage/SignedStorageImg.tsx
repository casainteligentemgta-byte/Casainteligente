'use client';

import { useEffect, useState } from 'react';
import { apiUrl } from '@/lib/http/apiUrl';
import { necesitaUrlFirmada } from '@/lib/storage/signedUrlRrhh';

type Props = {
  src?: string | null;
  alt: string;
  className?: string;
  /** Token del candidato (páginas públicas). Sin token se usa la API de RRHH (sesión). */
  token?: string | null;
};

export default function SignedStorageImg({ src, alt, className, token }: Props) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const raw = (src ?? '').trim();
    if (!raw) {
      setUrl(null);
      return;
    }
    if (!necesitaUrlFirmada(raw) && /^https?:\/\//i.test(raw)) {
      setUrl(raw);
      return;
    }
    if (!necesitaUrlFirmada(raw)) {
      setUrl(null);
      return;
    }
    const path = token
      ? `/api/registro/media-firmada?token=${encodeURIComponent(token)}&ref=${encodeURIComponent(raw)}`
      : `/api/rrhh/captacion/media?ref=${encodeURIComponent(raw)}`;
    void fetch(apiUrl(path))
      .then((r) => r.json())
      .then((j: { url?: string }) => {
        if (!cancelled) setUrl(j.url ?? null);
      })
      .catch(() => {
        if (!cancelled) setUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [src, token]);

  if (!url) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt={alt} className={className} />;
}
