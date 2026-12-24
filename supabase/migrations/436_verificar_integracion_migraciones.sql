-- 436 · Verificación de la integración GitHub ↔ Supabase (24-12-2026)
-- Inofensiva e idempotente: solo actualiza el comentario de una tabla nueva (435).
-- No cambia datos ni estructura.

comment on table public.rrhh_postulacion_enlaces is
  'Enlaces con token (general o por cargo) para que los postulantes llenen su hoja de vida y hagan el test según el cargo. Migraciones automáticas desde GitHub verificadas el 24-12-2026.';
