# Historial de migraciones

- 2026-12-22: se realineó el historial de migraciones de producción (`supabase_migrations.schema_migrations`) con `supabase/migrations/`. Respaldo previo: `public._schema_migrations_backup_20261222`.
- 2026-12-25: se incorporaron a `main` las migraciones `450`–`453` (ya aplicadas en producción desde el PR borrador #606) y se preparó la realineación de la fila `20261225182933` → `454` en `supabase_migrations.schema_migrations` (respaldo: `public._schema_migrations_backup_20261225`).
