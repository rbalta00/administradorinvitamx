// Lee TODAS las invitaciones guardadas usando la service_role key de Supabase (nunca la
// anon key) -- endpoint solo para el admin, protegido por el mismo Basic Auth de
// middleware.ts (ese archivo deja pasar /api/* en general para que RSVP/intake/
// notify-telegram funcionen sin sesión, pero excluye /api/admin/* de esa excepción a propósito).
//
// Por qué existe: antes App.tsx leía esta lista directo con la anon key desde el navegador.
// La anon key vive en el bundle público y las políticas RLS de Supabase son "allow all" para
// SELECT, así que cualquiera que la extrajera del bundle podía hacer un SELECT * sin filtro y
// descargar los datos de TODOS los clientes (nombre, teléfono, notas, datos bancarios) de un
// jalón -- no solo de una invitación puntual (que sí requiere adivinar un UUID al azar, riesgo
// aceptado, igual que un link "cualquiera con el link" de Google Docs). Este endpoint corre en
// el servidor con la service_role key (nunca baja al navegador) y solo responde si la petición
// ya pasó el Basic Auth del admin.
//
// Carga ligera para 200+ invitaciones (2026-11-19): por default esta respuesta YA NO incluye
// `datos_completos` de cada fila (el jsonb completo con fotos/itinerario/etc. de la
// invitación) -- antes se traía completo solo para poder mostrar el paquete en la lista, lo
// cual se vuelve pesado/lento con cientos de filas activas. En su lugar se extrae solo
// `paquete` directo en Postgres (`datos_completos->>paquete`, nunca baja el jsonb entero). Las
// acciones que sí necesitan el contenido completo de UNA invitación (abrir en editor, exportar
// JSON, duplicar) lo piden bajo demanda a `api/admin/get-invitacion.ts`. El único caso que
// todavía necesita el jsonb de TODAS de un jalón es el respaldo completo -- para eso, y solo
// para eso, se admite `?full=1`, que sí incluye `datos_completos` entero.
import type { IncomingMessage, ServerResponse } from "http";
import { createClient } from "@supabase/supabase-js";

const FONDOS_ROW_ID = "00000000-0000-0000-0000-000000000001";

// `clientes(folio, nombre, telefono_whatsapp)` (2026-11-22, "Folio de clienta"): embed de
// PostgREST vía la FK `invitaciones.cliente_id -> clientes.id` -- trae el folio de la clienta
// sin tener que hacer una segunda consulta ni duplicar el teléfono a mano.
const COLUMNAS_BASE = "id, nombre_quinceanera, fecha_fiesta, tema_elegido, estado, activo_hasta, updated_at, link_invitacion, telefono_whatsapp, precio_total, precio_pagado, pases_pagado, pdf_pagado, notas, link_pago, intake_actualizado_en, bloqueada, motivo_bloqueo, checkin_pagado, creado_por, complementos, pausada, pausada_en, motivo_pausa, cliente_id, es_prueba, clientes(folio, nombre, telefono_whatsapp)";

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== "GET") {
    res.statusCode = 405;
    res.end("Method not allowed");
    return;
  }

  const url = process.env.VITE_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ error: "Supabase no está configurado en el servidor" }));
    return;
  }

  try {
    const reqUrl = new URL(req.url || "", `http://${req.headers.host || "localhost"}`);
    const full = reqUrl.searchParams.get("full") === "1";
    const columnas = full ? `${COLUMNAS_BASE}, datos_completos` : `${COLUMNAS_BASE}, paquete:datos_completos->>paquete, tipoEvento:datos_completos->>tipoEvento, evento:datos_completos->>evento`;

    const supabase = createClient(url, serviceKey);
    const { data, error } = await supabase
      .from("invitaciones")
      .select(columnas)
      .neq("id", FONDOS_ROW_ID)
      .order("updated_at", { ascending: false });

    if (error) throw error;

    res.statusCode = 200;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(data || []));
  } catch (err: any) {
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ error: err?.message || "Error al leer invitaciones" }));
  }
}
