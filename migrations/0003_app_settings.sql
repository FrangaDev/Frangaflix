-- Ajustes globales que solo modifican las cuentas administradoras.
-- Vuelta atrás: DROP TABLE app_settings; el servidor trata la tabla ausente como valores por defecto.
CREATE TABLE IF NOT EXISTS app_settings (
  setting_key TEXT PRIMARY KEY,
  setting_value TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  updated_by TEXT NOT NULL
);
