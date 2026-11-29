// Moderación del "Álbum en vivo" (2026-11-29). Usa la service_role key en el servidor, igual que
// api/admin/abonos.ts y list-invitaciones.ts -- por eso vive bajo /api/admin/*, que el middleware
// protege con el Basic Auth del editor. Hace dos cosas, nada más:
//   GET    ?invitacion_id=<uuid>  -> fotos del álbum de esa invitación (más recientes al final)
//   DELETE ?id=<uuid>             -> quita UNA foto del álbum (solo la fila; el archivo de
//                                    Cloudinary se queda en v1)
// El panel nunca borra con la anon key: en la base, DELETE/UPDATE sobre album_fotos solo está
// permitido a usuarios autenticados (ver la migración), y este panel no tiene login de Supabase.
import type { IncomingMessage, ServerResponse } from "http";
import { createClient } from "@supabase/supabase-js";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function responder(res: ServerResponse, status: number, cuerpo: unknown): void {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(cuerpo));
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== "GET" && req.method !== "DELETE") {
    responder(res, 405, { error: "Método no permitido" });
    return;
  }

  const url = process.env.VITE_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    responder(res, 500, { error: "Supabase no está configurado en el servidor" });
    return;
  }

  const params = new URL(req.url || "/", "http://localhost").searchParams;
  const supabase = createClient(url, serviceKey);

  try {
    if (req.method === "GET") {
      const invitacionId = params.get("invitacion_id") || "";
      if (!UUID_RE.test(invitacionId)) {
        responder(res, 400, { error: "invitacion_id inválido" });
        return;
      }
      const { data, error } = await supabase
        .from("album_fotos")
        .select("id, url, created_at")
        .eq("invitacion_id", invitacionId)
        .order("created_at", { ascending: true });
      if (error) throw error;
      responder(res, 200, data || []);
      return;
    }

    // DELETE
    const id = params.get("id") || "";
    if (!UUID_RE.test(id)) {
      responder(res, 400, { error: "id inválido" });
      return;
    }
    const { error } = await supabase.from("album_fotos").delete().eq("id", id);
    if (error) throw error;
    responder(res, 200, { ok: true });
  } catch (err: any) {
    responder(res, 500, { error: err?.message || "Error en el álbum" });
  }
}
