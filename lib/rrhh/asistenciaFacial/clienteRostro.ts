'use client';

/**
 * Reconocimiento facial en el navegador con @vladmandic/human (modelos del lado del cliente).
 * La librería y los modelos se cargan desde jsDelivr y el service worker del kiosco los guarda
 * para funcionar sin conexión después de la primera carga.
 */

export const HUMAN_VERSION = '3.3.6';
export const HUMAN_SCRIPT = `https://cdn.jsdelivr.net/npm/@vladmandic/human@${HUMAN_VERSION}/dist/human.esm.js`;
export const HUMAN_MODELOS = `https://cdn.jsdelivr.net/npm/@vladmandic/human@${HUMAN_VERSION}/models/`;

type FaceResult = {
  embedding?: number[];
  score?: number;
  boxScore?: number;
  real?: number;
  live?: number;
  rotation?: { angle?: { yaw?: number; pitch?: number; roll?: number } };
  distance?: number;
};

type HumanLike = {
  load: () => Promise<void>;
  detect: (input: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement) => Promise<{ face: FaceResult[]; gesture: Array<{ gesture: string }> }>;
};

let instancia: Promise<HumanLike> | null = null;

export function cargarHuman(): Promise<HumanLike> {
  if (!instancia) {
    instancia = (async () => {
      const cargarModulo = new Function('u', 'return import(u)') as (u: string) => Promise<{ default: new (cfg: unknown) => HumanLike }>;
      const mod = await cargarModulo(HUMAN_SCRIPT);
      const human = new mod.default({
        modelBasePath: HUMAN_MODELOS,
        backend: 'webgl',
        cacheSensitivity: 0,
        filter: { enabled: true, equalization: false },
        face: {
          enabled: true,
          detector: { rotation: true, maxDetected: 2, minConfidence: 0.3 },
          mesh: { enabled: true },
          iris: { enabled: false },
          description: { enabled: true },
          emotion: { enabled: false },
          antispoof: { enabled: true },
          liveness: { enabled: true },
        },
        body: { enabled: false },
        hand: { enabled: false },
        gesture: { enabled: true },
        segmentation: { enabled: false },
      });
      await human.load();
      return human;
    })().catch((e) => {
      instancia = null;
      throw e;
    });
  }
  return instancia;
}

export type LecturaRostro = {
  embedding: number[] | null;
  gestos: string[];
  real: number | null;
  live: number | null;
  yaw: number | null;
  rostros: number;
};

export async function leerRostro(video: HTMLVideoElement): Promise<LecturaRostro> {
  const human = await cargarHuman();
  const r = await human.detect(video);
  const f = r.face?.[0];
  return {
    embedding: f?.embedding && f.embedding.length >= 64 ? Array.from(f.embedding) : null,
    gestos: (r.gesture ?? []).map((g) => g.gesture),
    real: f?.real ?? null,
    live: f?.live ?? null,
    yaw: f?.rotation?.angle?.yaw ?? null,
    rostros: r.face?.length ?? 0,
  };
}

export async function embeddingDeImagen(img: HTMLImageElement): Promise<number[] | null> {
  const human = await cargarHuman();
  const r = await human.detect(img);
  const f = r.face?.[0];
  return f?.embedding && f.embedding.length >= 64 ? Array.from(f.embedding) : null;
}

export function similitudLocal(a: readonly number[], b: readonly number[]): number {
  if (!a.length || a.length !== b.length) return 0;
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) sum += (a[i] - b[i]) ** 2;
  const dist = Math.round(100 * 25 * sum) / 100;
  if (dist === 0) return 1;
  const norm = (1 - Math.sqrt(dist) / 100 - 0.2) / 0.6;
  return Math.round(100 * Math.max(Math.min(norm, 1), 0)) / 100;
}

export type Reto = 'parpadeo' | 'girar';

export function retoCumplido(reto: Reto, gestos: string[], yawInicial: number | null, yawActual: number | null): boolean {
  if (reto === 'parpadeo') return gestos.some((g) => g.startsWith('blink'));
  if (gestos.some((g) => g === 'facing left' || g === 'facing right')) return true;
  if (yawInicial != null && yawActual != null && Math.abs(yawActual - yawInicial) > 0.25) return true;
  return false;
}

export function capturaJpeg(video: HTMLVideoElement, ancho = 320, calidad = 0.6): string | null {
  if (!video.videoWidth) return null;
  const escala = ancho / video.videoWidth;
  const c = document.createElement('canvas');
  c.width = ancho;
  c.height = Math.round(video.videoHeight * escala);
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(video, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', calidad);
}

export async function abrirCamara(video: HTMLVideoElement): Promise<MediaStream> {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
    audio: false,
  });
  video.srcObject = stream;
  video.setAttribute('playsinline', 'true');
  video.muted = true;
  await video.play();
  return stream;
}
