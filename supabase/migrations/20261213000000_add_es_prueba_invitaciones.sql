-- Marca de «invitación de prueba» (2026-12-13, sección «Pruebas» de «Mis Invitaciones»).
-- Tri-estado a propósito:
--   NULL  = automático: se considera prueba si el nombre contiene «prueba» (lo decide la app).
--   TRUE  = forzada a «Pruebas» (marcada a mano).
--   FALSE = forzada a clientes reales (se marcó por error o el nombre trae «prueba» pero es real).
-- Aditiva, nullable y sin default: no cambia ninguna fila existente. Idempotente.

ALTER TABLE invitaciones ADD COLUMN IF NOT EXISTS es_prueba boolean;
