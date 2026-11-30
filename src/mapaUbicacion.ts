// Imagen de mapa estática para las secciones de Ceremonia y Recepción (2026-11-30).
//
// Genera, a partir del nombre del lugar + dirección que ya capturó el admin o la clienta, una
// imagen PNG de 640×400 con el área del lugar (tiles de OpenStreetMap, zoom 16) y un pin rojo en
// el centro. La imagen se sube a Cloudinary con el mismo preset no firmado que las fotos de la
// app (ver `subirImagenPublica` en App.tsx, que se recibe como parámetro para no crear un ciclo
// de imports). No usa ninguna API key, ni iframes, ni scripts externos.
//
// Cuándo corre: SOLO al guardar (editor, `ejecutarGuardadoYObtenerCodigo`; y formulario de la
// clienta, `IntakeForm.handleEnviar`). Nunca en el render. Cualquier falla (sin geocodificar,
// tile que no carga, canvas contaminado, subida fallida, timeout) devuelve `undefined` y el
// guardado sigue exactamente igual que antes, sin imagen y sin mostrar ningún error.

import type { InvitacionDatos } from "./types";

type VenueDatos = {
  lugar: string;
  hora: string;
  direccion: string;
  maps: string;
  mapaImg?: string;
  mapaImgFuente?: string;
};

/** Tiempo máximo por lugar (ceremonia/recepción). Pasado este tiempo se guarda sin imagen. */
export const MAPA_TIMEOUT_MS = 8000;

/** Si un lugar no se pudo generar, no se reintenta durante este tiempo (evita pagar el timeout
 *  completo en cada guardado cuando Nominatim no encuentra la dirección o está caído). */
const MAPA_REINTENTO_TRAS_FALLO_MS = 10 * 60 * 1000;

const TAMANO_TILE = 256;
const ZOOM_MAPA = 16;
const ANCHO_IMAGEN = 640;
const ALTO_IMAGEN = 400;
const TEXTO_ATRIBUCION = "© OpenStreetMap contributors";

const fallosRecientes = new Map<string, number>();

/** Texto de búsqueda: "lugar, dirección" omitiendo lo vacío. Cadena vacía si no hay nada. */
export function construirQueryMapa(lugar: string, direccion: string): string {
  return [lugar, direccion]
    .map(s => (s || "").trim())
    .filter(Boolean)
    .join(", ");
}

/** Pausa de cortesía entre consultas de la cadena de respaldo (política de uso de Nominatim). */
const PAUSA_ENTRE_CONSULTAS_MS = 350;

/** Cadena de consultas de respaldo, en orden de prioridad y sin repetidos:
 *  1) "lugar, dirección" (la consulta completa de siempre), 2) "lugar" solo, 3) "dirección" sola.
 *  Nominatim no encuentra algunas direcciones completas (p. ej. "s/n" o abreviaturas), pero sí el
 *  nombre del lugar; por eso se prueba cada parte por separado si la consulta completa no da nada. */
export function construirQueriesMapa(lugar: string, direccion: string): string[] {
  const candidatas = [
    construirQueryMapa(lugar, direccion),
    (lugar || "").trim(),
    (direccion || "").trim()
  ];
  return candidatas.filter((q, i) => q && candidatas.indexOf(q) === i);
}

/** Coordenadas (lat, lon) del primer resultado de Nominatim, o null. */
async function geocodificar(query: string): Promise<{ lat: number; lon: number } | null> {
  const resp = await fetch(
    `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(query)}`
  );
  if (!resp.ok) return null;
  const arr = await resp.json();
  const lat = parseFloat(arr?.[0]?.lat);
  const lon = parseFloat(arr?.[0]?.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  return { lat, lon };
}

/** Posición en píxeles "del mundo" (zoom dado) para una coordenada. Matemática estándar de tiles. */
function aPixelMundo(lat: number, lon: number, zoom: number): { x: number; y: number } {
  const escala = Math.pow(2, zoom) * TAMANO_TILE;
  const x = ((lon + 180) / 360) * escala;
  const latRad = (lat * Math.PI) / 180;
  const y = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * escala;
  return { x, y };
}

function cargarTile(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("No se pudo cargar un tile del mapa."));
    img.src = url;
  });
}

/** Dibuja el mapa con el pin y la atribución, y regresa el PNG como File. */
async function componerImagenMapa(lat: number, lon: number): Promise<File> {
  const canvas = document.createElement("canvas");
  canvas.width = ANCHO_IMAGEN;
  canvas.height = ALTO_IMAGEN;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas no disponible.");

  const centro = aPixelMundo(lat, lon, ZOOM_MAPA);
  const izquierda = centro.x - ANCHO_IMAGEN / 2;
  const arriba = centro.y - ALTO_IMAGEN / 2;
  const nTiles = Math.pow(2, ZOOM_MAPA);

  const tx0 = Math.floor(izquierda / TAMANO_TILE);
  const tx1 = Math.floor((izquierda + ANCHO_IMAGEN - 1) / TAMANO_TILE);
  const ty0 = Math.floor(arriba / TAMANO_TILE);
  const ty1 = Math.floor((arriba + ALTO_IMAGEN - 1) / TAMANO_TILE);

  ctx.fillStyle = "#e8e4dc";
  ctx.fillRect(0, 0, ANCHO_IMAGEN, ALTO_IMAGEN);

  const trabajos: Promise<void>[] = [];
  for (let ty = ty0; ty <= ty1; ty++) {
    if (ty < 0 || ty >= nTiles) continue;
    for (let tx = tx0; tx <= tx1; tx++) {
      const wx = ((tx % nTiles) + nTiles) % nTiles; // el mundo da la vuelta en longitud
      const url = `https://tile.openstreetmap.org/${ZOOM_MAPA}/${wx}/${ty}.png`;
      const dx = tx * TAMANO_TILE - izquierda;
      const dy = ty * TAMANO_TILE - arriba;
      trabajos.push(cargarTile(url).then(img => { ctx.drawImage(img, dx, dy, TAMANO_TILE, TAMANO_TILE); }));
    }
  }
  await Promise.all(trabajos);

  // Pin en el centro exacto: cabeza circular + punta, rojo con contorno blanco.
  const cx = ANCHO_IMAGEN / 2;
  const cy = ALTO_IMAGEN / 2;
  ctx.fillStyle = "#B91C1C";
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx - 10, cy - 18);
  ctx.lineTo(cx, cy);
  ctx.lineTo(cx + 10, cy - 18);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy - 26, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(cx, cy - 26, 4, 0, Math.PI * 2);
  ctx.fill();

  // Atribución discreta en la esquina: el crédito viaja con la imagen misma.
  ctx.font = "11px sans-serif";
  const anchoTexto = ctx.measureText(TEXTO_ATRIBUCION).width + 12;
  ctx.fillStyle = "rgba(255,255,255,0.75)";
  ctx.fillRect(ANCHO_IMAGEN - anchoTexto, ALTO_IMAGEN - 18, anchoTexto, 18);
  ctx.fillStyle = "rgba(30,30,30,0.9)";
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  ctx.fillText(TEXTO_ATRIBUCION, ANCHO_IMAGEN - 6, ALTO_IMAGEN - 9);

  // Si algún tile vino de otro origen sin CORS, el canvas queda contaminado y toBlob lanza:
  // eso cae en el catch de quien llame y se guarda sin imagen.
  const blob: Blob = await new Promise((resolve, reject) => {
    canvas.toBlob(b => (b ? resolve(b) : reject(new Error("No se pudo exportar el mapa."))), "image/png");
  });
  return new File([blob], "mapa-ubicacion.png", { type: "image/png" });
}

/** Un intento completo sin límite de tiempo: geocodificar (con cadena de respaldo) → componer → subir.
 *  Null ante cualquier falla. */
async function generarImagenMapa(
  lugar: string,
  direccion: string,
  subir: (file: File) => Promise<string>,
  control: { cancelado: boolean }
): Promise<string | null> {
  try {
    let coords: { lat: number; lon: number } | null = null;
    const consultas = construirQueriesMapa(lugar, direccion);
    for (let i = 0; i < consultas.length && !coords; i++) {
      if (control.cancelado) return null;
      if (i > 0) await new Promise(resolve => setTimeout(resolve, PAUSA_ENTRE_CONSULTAS_MS));
      if (control.cancelado) return null;
      try {
        coords = await geocodificar(consultas[i]);
      } catch {
        // Un fallo de red en una consulta no cancela el resto de la cadena.
        coords = null;
      }
    }
    if (!coords || control.cancelado) return null;
    const file = await componerImagenMapa(coords.lat, coords.lon);
    if (control.cancelado) return null;
    const url = await subir(file);
    return url || null;
  } catch {
    return null;
  }
}

/** Igual que generarImagenMapa pero con límite duro de tiempo. Al vencer el límite marca el
 *  intento como cancelado (para no subir a Cloudinary después de que el guardado ya siguió). */
export async function generarImagenMapaConLimite(
  lugar: string,
  direccion: string,
  subir: (file: File) => Promise<string>,
  limiteMs: number = MAPA_TIMEOUT_MS
): Promise<string | null> {
  const query = construirQueryMapa(lugar, direccion);
  if (!query) return null;
  const control = { cancelado: false };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limite = new Promise<null>(resolve => {
    timer = setTimeout(() => {
      control.cancelado = true;
      resolve(null);
    }, limiteMs);
  });
  const resultado = await Promise.race([generarImagenMapa(lugar, direccion, subir, control), limite]);
  if (timer) clearTimeout(timer);
  return resultado;
}

async function resolverMapaDeLugar(
  venue: VenueDatos | undefined,
  subir: (file: File) => Promise<string>
): Promise<{ mapaImg?: string; mapaImgFuente?: string }> {
  const query = construirQueryMapa(venue?.lugar || "", venue?.direccion || "");
  // Sin lugar ni dirección no hay mapa que mostrar: se quita cualquier imagen vieja.
  if (!query) return { mapaImg: undefined, mapaImgFuente: undefined };
  // Imagen vigente: la dirección no cambió desde que se generó.
  if (venue?.mapaImg && venue.mapaImgFuente === query) {
    return { mapaImg: venue.mapaImg, mapaImgFuente: venue.mapaImgFuente };
  }
  const fallaReciente = fallosRecientes.get(query);
  if (fallaReciente && Date.now() - fallaReciente < MAPA_REINTENTO_TRAS_FALLO_MS) {
    // Si la imagen previa era de otra dirección, ya se descartó arriba (no coincide la fuente).
    return { mapaImg: undefined, mapaImgFuente: undefined };
  }
  const url = await generarImagenMapaConLimite(venue?.lugar || "", venue?.direccion || "", subir);
  if (!url) {
    fallosRecientes.set(query, Date.now());
    // Sin imagen nueva: si la previa era de otra dirección, NO se conserva (apuntaría al lugar equivocado).
    return { mapaImg: undefined, mapaImgFuente: undefined };
  }
  fallosRecientes.delete(query);
  return { mapaImg: url, mapaImgFuente: query };
}

/** Resuelve mapaImg/mapaImgFuente de ceremonia y recepción en paralelo (tope total ~MAPA_TIMEOUT_MS).
 *  Nunca lanza: cada lugar que falla simplemente queda sin imagen. */
export async function resolverMapasUbicacion<T extends Partial<InvitacionDatos>>(
  datos: T,
  subir: (file: File) => Promise<string>
): Promise<T> {
  const [mapaCeremonia, mapaRecepcion] = await Promise.all([
    resolverMapaDeLugar(datos.ceremonia as VenueDatos | undefined, subir).catch(() => ({})),
    resolverMapaDeLugar(datos.recepcion as VenueDatos | undefined, subir).catch(() => ({}))
  ]);
  return {
    ...datos,
    ceremonia: { ...(datos.ceremonia as VenueDatos), ...mapaCeremonia },
    recepcion: { ...(datos.recepcion as VenueDatos), ...mapaRecepcion }
  };
}

/** ¿Cambió alguna imagen de mapa entre dos versiones de datos? (para decidir si el editor la refleja). */
export function mapasCambiaron(a: Partial<InvitacionDatos>, b: Partial<InvitacionDatos>): boolean {
  return (
    (a.ceremonia?.mapaImg || "") !== (b.ceremonia?.mapaImg || "") ||
    (a.ceremonia?.mapaImgFuente || "") !== (b.ceremonia?.mapaImgFuente || "") ||
    (a.recepcion?.mapaImg || "") !== (b.recepcion?.mapaImg || "") ||
    (a.recepcion?.mapaImgFuente || "") !== (b.recepcion?.mapaImgFuente || "")
  );
}
