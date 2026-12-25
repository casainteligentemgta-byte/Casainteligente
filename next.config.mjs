import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,

  // Next 14: paquetes nativos solo en Node (no en el bundle del cliente)
  experimental: {
    serverComponentsExternalPackages: [
      '@react-pdf/renderer',
      'canvas',
      'mdb-reader',
      'browserify-aes',
      'create-hash',
      'fast-xml-parser',
      'pako',
      'puppeteer',
      'handlebars',
    ],
  },

  // ─── Compresión gzip/brotli en producción ───────────────────────────────────────
  compress: true,

  // ─── Imágenes optimizadas ───────────────────────────────────────────────────────
  images: {
    formats: ['image/avif', 'image/webp'],
    // Tiempo de caché de imágenes optimizadas (1 semana)
    minimumCacheTTL: 60 * 60 * 24 * 7,
    deviceSizes: [640, 750, 828, 1080, 1200, 1920],
    imageSizes: [16, 32, 48, 64, 96, 128, 256],
  },

  // ─── Headers de seguridad y caché ───────────────────────────────────────────────
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'X-XSS-Protection', value: '1; mode=block' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
          // camera=(self): el registro y el onboarding abren getUserMedia (foto de frente).
          { key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=(self)' },
        ],
      },
      {
        // Caché agresivo para assets estáticos de Next.js
        source: '/_next/static/(.*)',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
        ],
      },
    ];
  },

  // ─── Redirecciones ──────────────────────────────────────────────────────────────
  async redirects() {
    return [
      // El centro de cuellos de botella pasó a llamarse Torre de Control (avisos viejos de Telegram).
      { source: '/compras/cuellos-botella', destination: '/compras/torre-control', permanent: true },
      // Solo el dashboard legacy de staff → hub RRHH.
      // NO redirigir /reclutamiento ni /reclutamiento/*: ahí viven
      // postulación pública (?need=), onboarding y hoja de vida.
      // NO redirigir /registro ni /registro/*: captación pública, planilla PDF
      // y contrato laboral del obrero (alta rápida staff está en /rrhh/registro).
      { source: '/reclutamiento/dashboard', destination: '/rrhh/reclutamiento', permanent: true },
      // Enlace legacy de CV genérico → onboarding legal (hoja_vida_obrero).
      { source: '/onboarding/hoja-de-vida/:token', destination: '/reclutamiento/onboarding/:token', permanent: false },
      // Hub talento → RRHH; mantener públicas /talento/examen y evaluación obrero.
      { source: '/talento', destination: '/rrhh/hojas-vida', permanent: false },
      { source: '/talento/admin', destination: '/rrhh/hojas-vida', permanent: false },
      { source: '/talento/admin/:path*', destination: '/rrhh/hojas-vida', permanent: false },
      { source: '/talento/obras', destination: '/rrhh/hojas-vida', permanent: false },
      { source: '/talento/obras/:path*', destination: '/rrhh/hojas-vida', permanent: false },
      { source: '/rrhh', destination: '/rrhh/hojas-vida', permanent: false },
      { source: '/operaciones/inventario', destination: '/almacen?cuadro=inventario', permanent: true },
      { source: '/almacen/movimientos', destination: '/almacen?cuadro=movimientos', permanent: true },
      { source: '/almacen/movimientos/:path*', destination: '/almacen?cuadro=movimientos', permanent: true },
      { source: '/almacen/kardex', destination: '/almacen?cuadro=trazabilidad', permanent: true },
      { source: '/almacen/kardex/:path*', destination: '/almacen?cuadro=trazabilidad', permanent: true },
      { source: '/almacen/trazabilidad', destination: '/almacen?cuadro=trazabilidad', permanent: false },
      { source: '/almacen/procurement', destination: '/almacen/recepcion?tab=transito', permanent: true },
      { source: '/almacen/procurement/quality', destination: '/almacen/recepcion?tab=transito', permanent: true },
      // Las listas de proveedor ya no viven en el código: se suben desde Importar lista.
      { source: '/productos/cargar-catalogos-2026', destination: '/productos/importar-lista', permanent: false },
      // Un solo directorio de clientes: /clientes. Las vistas antiguas llevan ahí.
      { source: '/clientes/crm', destination: '/clientes', permanent: false },
      { source: '/personas', destination: '/clientes', permanent: false },
      { source: '/personas/:path*', destination: '/clientes', permanent: false },
      { source: '/nexus/clientes', destination: '/clientes', permanent: false },
      { source: '/nexus/clientes/:path*', destination: '/clientes', permanent: false },
    ];
  },

  // ─── Webpack (solo ajustes de desarrollo) ───────────────────────────────────────
  webpack: (config, { dev, isServer }) => {
    // En dev: aumentar timeout de carga de chunks y desactivar caché filesystem
    // (evita "Cannot find module './1682.js'" tras hot-reload agresivo)
    if (dev) {
      if (config.output) config.output.chunkLoadTimeout = 300_000;
      config.cache = false;
    }

    if (isServer) {
      // No bundlear mdb-reader: Node resuelve la entrada "node" del paquete en runtime
      const prev = config.externals;
      const mdbExternal = ({ request }, callback) => {
        if (request === 'mdb-reader' || (typeof request === 'string' && request.startsWith('mdb-reader/'))) {
          return callback(null, `commonjs ${request}`);
        }
        callback();
      };
      if (Array.isArray(prev)) {
        config.externals = [...prev, mdbExternal];
      } else if (typeof prev === 'function') {
        config.externals = (ctx, cb) => {
          mdbExternal(ctx, (err, result) => {
            if (result) return cb(err, result);
            prev(ctx, cb);
          });
        };
      } else {
        config.externals = [mdbExternal];
      }
    }

    // Konva: `main` → index-node.js (require('canvas')). Preferir entry browser
    // y stubear canvas también en el compile server de Client Components.
    config.resolve = config.resolve ?? {};
    config.resolve.alias = {
      ...(config.resolve.alias ?? {}),
      'konva/lib/index-node.js': path.resolve(
        __dirname,
        'node_modules/konva/lib/index.js',
      ),
    };
    config.resolve.fallback = {
      ...(config.resolve.fallback ?? {}),
      canvas: false,
      ...(isServer
        ? {}
        : {
            fs: false,
            path: false,
            stream: false,
          }),
    };
    if (!isServer) {
      config.resolve.mainFields = ['browser', 'module', 'main'];
    }

    return config;
  },

  // ─── Logging de fetch en producción (desactivado para reducir ruido) ─────────────
  logging: {
    fetches: {
      fullUrl: false,
    },
  },
};

export default nextConfig;
