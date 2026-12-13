// Acomodo de mesas (2026-11-29) -- lógica PURA, sin React ni Supabase, para poder probarla con
// Node sin tocar datos reales. Todo vive en `datos_completos` de la invitación:
//   - `datos.mesas`: definición del salón (nombre + lugares por mesa), campo nuevo de este cambio.
//   - `datos.invitados[].mesa`: el campo de texto que YA existía. Asignar una familia a una mesa
//     = escribir el nombre de la mesa ahí. Así el pase del invitado, su bloque "Mesa" y el link
//     corto (`m`) siguen funcionando sin ningún cambio.
// Ver PanelAcomodoMesas (src/PanelAcomodoMesas.tsx) para la UI del editor y CheckinPage en App.tsx
// para la puerta.
import type { InvitacionDatos } from "./types";

export type MesaSalon = { nombre: string; lugares: number };
export type InvitadoDatos = InvitacionDatos["invitados"][number];

export const LUGARES_MESA_DEFAULT = 10;
export const LUGARES_MESA_MAX = 50;
export const MESAS_MAX = 100;
export const NOMBRE_MESA_MAX = 40;

/** Pases activos = la sección "pases" no está excluida (mismo criterio que el editor en la
 *  pestaña Lista de invitados). Sin pases no hay lista de familias y la vista no existe. */
export function pasesActivosEnInvitacion(datos: Pick<InvitacionDatos, "seccionesExcluidas">): boolean {
  return !(datos.seccionesExcluidas || []).includes("pases");
}

/** Lee `datos.mesas` de forma defensiva (datos viejos o editados a mano pueden venir raros). */
export function mesasDeDatos(datos: Pick<InvitacionDatos, "mesas">): MesaSalon[] {
  const raw: unknown = (datos as { mesas?: unknown }).mesas;
  if (!Array.isArray(raw)) return [];
  const salida: MesaSalon[] = [];
  for (const m of raw) {
    if (!m || typeof m !== "object") continue;
    const nombre = typeof (m as MesaSalon).nombre === "string" ? (m as MesaSalon).nombre.trim() : "";
    if (!nombre) continue;
    const l = Number((m as MesaSalon).lugares);
    salida.push({
      nombre,
      lugares: Number.isFinite(l) && l >= 1 ? Math.min(Math.floor(l), LUGARES_MESA_MAX) : LUGARES_MESA_DEFAULT
    });
  }
  return salida;
}

/** Valida un nombre de mesa contra las demás. Devuelve el mensaje de error o null si está bien. */
export function validarNombreMesa(nombre: string, mesas: MesaSalon[], indexIgnorar?: number): string | null {
  const limpio = nombre.trim();
  if (!limpio) return "La mesa necesita un nombre.";
  if (limpio.length > NOMBRE_MESA_MAX) return `El nombre de la mesa no puede pasar de ${NOMBRE_MESA_MAX} caracteres.`;
  const repetido = mesas.some((m, i) => i !== indexIgnorar && m.nombre.toLowerCase() === limpio.toLowerCase());
  if (repetido) return `Ya existe una mesa llamada "${limpio}".`;
  return null;
}

/** Devuelve el primer "Mesa N" libre (N = 1, 2, 3...) según los nombres ya usados. */
export function nombreMesaLibre(mesas: MesaSalon[], base = "Mesa"): string {
  const usados = new Set(mesas.map(m => m.nombre.toLowerCase()));
  let n = 1;
  while (usados.has(`${base} ${n}`.toLowerCase())) n++;
  return `${base} ${n}`;
}

function lugaresValidos(lugares: number): number | null {
  const n = Math.floor(Number(lugares));
  if (!Number.isFinite(n) || n < 1 || n > LUGARES_MESA_MAX) return null;
  return n;
}

/** Alta rápida: crea `cantidad` mesas de `lugares` asientos, numeradas en orden sin repetir. */
export function crearMesas(
  mesas: MesaSalon[],
  cantidad: number,
  lugares: number
): { mesas: MesaSalon[]; error?: string } {
  const n = Math.floor(Number(cantidad));
  if (!Number.isFinite(n) || n < 1) return { mesas, error: "Indica cuántas mesas quieres crear (mínimo 1)." };
  const l = lugaresValidos(lugares);
  if (l === null) return { mesas, error: `Los lugares por mesa deben ser entre 1 y ${LUGARES_MESA_MAX}.` };
  if (mesas.length + n > MESAS_MAX) return { mesas, error: `Un salón no puede pasar de ${MESAS_MAX} mesas.` };
  const nuevas: MesaSalon[] = [];
  let todas = [...mesas];
  for (let i = 0; i < n; i++) {
    const nombre = nombreMesaLibre(todas);
    const mesa = { nombre, lugares: l };
    nuevas.push(mesa);
    todas = [...todas, mesa];
  }
  return { mesas: [...mesas, ...nuevas] };
}

/** Renombra una mesa y actualiza en la misma operación a las familias que estaban sentadas ahí,
 *  para que nadie quede "perdido" por un cambio de nombre. */
export function renombrarMesa(
  datos: Pick<InvitacionDatos, "mesas" | "invitados">,
  index: number,
  nuevoNombre: string
): { mesas: MesaSalon[]; invitados: InvitadoDatos[]; error?: string } {
  const mesas = mesasDeDatos(datos);
  const actual = mesas[index];
  const invitados = datos.invitados || [];
  if (!actual) return { mesas, invitados, error: "Esa mesa ya no existe." };
  const error = validarNombreMesa(nuevoNombre, mesas, index);
  if (error) return { mesas, invitados, error };
  const nombreNuevo = nuevoNombre.trim();
  return {
    mesas: mesas.map((m, i) => (i === index ? { ...m, nombre: nombreNuevo } : m)),
    invitados: invitados.map(inv =>
      (inv.mesa || "").trim() === actual.nombre ? { ...inv, mesa: nombreNuevo } : inv
    )
  };
}

export function cambiarLugaresMesa(
  mesas: MesaSalon[],
  index: number,
  lugares: number
): { mesas: MesaSalon[]; error?: string } {
  const l = lugaresValidos(lugares);
  if (l === null) return { mesas, error: `Los lugares por mesa deben ser entre 1 y ${LUGARES_MESA_MAX}.` };
  return { mesas: mesas.map((m, i) => (i === index ? { ...m, lugares: l } : m)) };
}

/** Borra una mesa. Si tenía familias sentadas, esas quedan sin mesa (el caller debe avisar antes). */
export function borrarMesa(
  datos: Pick<InvitacionDatos, "mesas" | "invitados">,
  index: number
): { mesas: MesaSalon[]; invitados: InvitadoDatos[]; familiasDesasignadas: number } {
  const mesas = mesasDeDatos(datos);
  const borrada = mesas[index];
  const invitados = datos.invitados || [];
  if (!borrada) return { mesas, invitados, familiasDesasignadas: 0 };
  let desasignadas = 0;
  const nuevosInvitados = invitados.map(inv => {
    if ((inv.mesa || "").trim() === borrada.nombre) {
      desasignadas++;
      return { ...inv, mesa: "" };
    }
    return inv;
  });
  return {
    mesas: mesas.filter((_, i) => i !== index),
    invitados: nuevosInvitados,
    familiasDesasignadas: desasignadas
  };
}

/** Cuántas familias están sentadas en esa mesa (para el aviso antes de borrarla). */
export function familiasEnMesa(invitados: InvitadoDatos[], nombreMesa: string): number {
  return invitados.filter(inv => (inv.mesa || "").trim() === nombreMesa).length;
}

/** Asigna una familia (por su índice en `invitados`) a una mesa, o la deja sin mesa con "". */
export function asignarMesaFamilia(invitados: InvitadoDatos[], indexInvitado: number, nombreMesa: string): InvitadoDatos[] {
  const limpio = nombreMesa.trim();
  return invitados.map((inv, i) => (i === indexInvitado ? { ...inv, mesa: limpio } : inv));
}

/** Estado de la respuesta de una familia en el RSVP (tabla `confirmaciones`). "pendiente" = aún
 *  no hay ninguna respuesta con su nombre. */
export type EstadoRSVP = "si" | "no" | "pendiente";

/** Lo mínimo que se necesita de una fila de `confirmaciones` para cruzarla con las familias. */
export interface ConfirmacionMinima {
  nombre_invitado: string;
  asistencia: "si" | "no";
  num_personas?: number;
  creado_en?: string;
}

export interface FamiliaAcomodo {
  indice: number;
  nombre: string;
  pases: number;
  /** Respuesta de RSVP. "pendiente" también cuando no se cargaron confirmaciones. */
  rsvp: EstadoRSVP;
  /** Personas que dijo traer en su RSVP (solo si confirmó). */
  personasConfirmadas?: number;
}

export interface TablaAcomodo {
  indice: number;
  nombre: string;
  lugares: number;
  ocupados: number;
  /** Lugares que se pasan de la capacidad (0 = cabe). Aviso, no bloqueo. */
  sobrecupo: number;
  familias: FamiliaAcomodo[];
}

export interface ResumenAcomodo {
  tablas: TablaAcomodo[];
  /** Familias sin mesa (incluye las que tienen un texto de mesa que ya no coincide con ninguna). */
  sinMesa: Array<FamiliaAcomodo & { mesaSuelta: string }>;
  totales: {
    familiasTotal: number;
    familiasAcomodadas: number;
    lugaresTotales: number;
    lugaresOcupados: number;
    /** Mesas cuyos pases asignados pasan su capacidad. */
    mesasConSobrecupo: number;
    /** Suma de lugares que se pasan, entre todas las mesas. */
    lugaresDeSobrecupo: number;
    /** Familias que confirmaron "sí" por RSVP y todavía no tienen mesa. */
    confirmadasSinMesa: number;
  };
}

const pasesDe = (inv: InvitadoDatos): number => {
  const n = Math.floor(Number(inv.pases));
  return Number.isFinite(n) && n > 0 ? n : 0;
};

const normalizarNombre = (n: string | undefined | null): string => (n || "").trim().toLowerCase();

/** Cruza cada familia con su respuesta de RSVP, por nombre (mismo criterio que ya usa "Mis
 *  Invitaciones": sin importar mayúsculas ni espacios de los extremos). Si una familia respondió
 *  más de una vez, manda la respuesta más reciente. Devuelve un arreglo paralelo a `invitados`. */
export function estadoRSVPPorFamilia(
  invitados: InvitadoDatos[],
  confirmaciones: ConfirmacionMinima[] | null | undefined
): Array<{ rsvp: EstadoRSVP; personas?: number }> {
  const ultima = new Map<string, ConfirmacionMinima>();
  for (const c of confirmaciones || []) {
    const k = normalizarNombre(c.nombre_invitado);
    if (!k) continue;
    const previa = ultima.get(k);
    // Fechas ISO comparan bien como texto; sin fecha, gana la que llega después en la lista.
    if (!previa || (c.creado_en || "") >= (previa.creado_en || "")) ultima.set(k, c);
  }
  return invitados.map(inv => {
    const c = ultima.get(normalizarNombre(inv.nombre));
    if (!c) return { rsvp: "pendiente" as const };
    if (c.asistencia === "si") {
      const n = Math.floor(Number(c.num_personas));
      return { rsvp: "si" as const, personas: Number.isFinite(n) && n > 0 ? n : undefined };
    }
    return { rsvp: "no" as const };
  });
}

/** Arma el acomodo completo a partir de los datos. Es la única fuente de los contadores, las
 *  tarjetas, la lista de sin mesa y el resumen imprimible. `confirmaciones` es opcional: sin ellas
 *  todas las familias salen "pendiente" y el acomodo funciona igual. */
export function resumenAcomodo(
  datos: Pick<InvitacionDatos, "mesas" | "invitados">,
  confirmaciones?: ConfirmacionMinima[] | null
): ResumenAcomodo {
  const mesas = mesasDeDatos(datos);
  const invitados = datos.invitados || [];
  const rsvps = estadoRSVPPorFamilia(invitados, confirmaciones);
  const porNombre = new Map<string, number>();
  mesas.forEach((m, i) => porNombre.set(m.nombre, i));

  const tablas: TablaAcomodo[] = mesas.map((m, i) => ({
    indice: i, nombre: m.nombre, lugares: m.lugares, ocupados: 0, sobrecupo: 0, familias: []
  }));
  const sinMesa: ResumenAcomodo["sinMesa"] = [];

  invitados.forEach((inv, indice) => {
    const nombre = inv.nombre || "";
    const pases = pasesDe(inv);
    const textoMesa = (inv.mesa || "").trim();
    const idxMesa = textoMesa ? porNombre.get(textoMesa) : undefined;
    const fam: FamiliaAcomodo = { indice, nombre, pases, rsvp: rsvps[indice].rsvp, personasConfirmadas: rsvps[indice].personas };
    if (idxMesa !== undefined) {
      tablas[idxMesa].familias.push(fam);
      tablas[idxMesa].ocupados += pases;
    } else {
      sinMesa.push({ ...fam, mesaSuelta: textoMesa });
    }
  });

  tablas.forEach(t => {
    t.sobrecupo = Math.max(0, t.ocupados - t.lugares);
  });

  const familiasAcomodadas = tablas.reduce((acc, t) => acc + t.familias.length, 0);
  return {
    tablas,
    sinMesa,
    totales: {
      familiasTotal: invitados.length,
      familiasAcomodadas,
      lugaresTotales: mesas.reduce((acc, m) => acc + m.lugares, 0),
      lugaresOcupados: tablas.reduce((acc, t) => acc + t.ocupados, 0),
      mesasConSobrecupo: tablas.filter(t => t.sobrecupo > 0).length,
      lugaresDeSobrecupo: tablas.reduce((acc, t) => acc + t.sobrecupo, 0),
      confirmadasSinMesa: sinMesa.filter(f => f.rsvp === "si").length
    }
  };
}

/** Qué pasaría en `nombreMesa` si la familia `indiceFamilia` se sentara ahí: lugares ocupados
 *  resultantes y cuánto se pasaría. Si la familia ya está en esa mesa, no se cuenta dos veces. */
export function ocupacionAlAsignar(
  resumen: ResumenAcomodo,
  nombreMesa: string,
  indiceFamilia: number,
  pasesFamilia: number
): { ocupados: number; lugares: number; sobrecupo: number } | null {
  const t = resumen.tablas.find(x => x.nombre === nombreMesa);
  if (!t) return null;
  const yaEstaba = t.familias.some(f => f.indice === indiceFamilia);
  const ocupados = t.ocupados + (yaEstaba ? 0 : pasesFamilia);
  return { ocupados, lugares: t.lugares, sobrecupo: Math.max(0, ocupados - t.lugares) };
}

function escaparHTML(texto: string): string {
  return texto
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Hoja imprimible: solo texto, sin logos ni datos del negocio (ver encargo). Se abre en una
 *  ventana nueva y el navegador la imprime o guarda como PDF. */
export function generarHTMLAcomodoImprimible(titulo: string, resumen: ResumenAcomodo): string {
  const t = resumen.totales;
  const tablasHTML = resumen.tablas.map(tabla => {
    const filas = tabla.familias.length
      ? tabla.familias.map(f => `<li><span>${escaparHTML(f.nombre)}</span><span>${f.pases} ${f.pases === 1 ? "lugar" : "lugares"}</span></li>`).join("")
      : `<li class="vacia">Sin familias asignadas</li>`;
    const aviso = tabla.sobrecupo > 0 ? ` <em>(se pasa por ${tabla.sobrecupo})</em>` : "";
    return `<section class="mesa">
  <h2>${escaparHTML(tabla.nombre)} <small>${tabla.ocupados} de ${tabla.lugares} lugares${aviso}</small></h2>
  <ul>${filas}</ul>
</section>`;
  }).join("\n");
  const sinMesaHTML = resumen.sinMesa.length
    ? `<section class="mesa sin-mesa"><h2>Sin mesa asignada</h2><ul>${resumen.sinMesa.map(f =>
        `<li><span>${escaparHTML(f.nombre)}${f.rsvp === "si" ? " (confirmó)" : f.rsvp === "no" ? " (no asiste)" : ""}</span><span>${f.pases} ${f.pases === 1 ? "lugar" : "lugares"}</span></li>`).join("")}</ul></section>`
    : "";
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<title>Acomodo de mesas - ${escaparHTML(titulo)}</title>
<style>
  body { font-family: Arial, Helvetica, sans-serif; color: #111; margin: 24px; font-size: 13px; }
  h1 { font-size: 20px; margin: 0 0 4px; }
  .resumen { margin: 0 0 18px; color: #333; }
  .mesa { break-inside: avoid; border: 1px solid #bbb; border-radius: 6px; padding: 10px 12px; margin-bottom: 10px; }
  .mesa h2 { font-size: 15px; margin: 0 0 6px; }
  .mesa h2 small { font-weight: normal; color: #555; font-size: 12px; }
  .mesa ul { list-style: none; margin: 0; padding: 0; }
  .mesa li { display: flex; justify-content: space-between; padding: 3px 0; border-bottom: 1px dotted #ddd; }
  .mesa li.vacia { color: #888; font-style: italic; border-bottom: none; }
  .sin-mesa { border-style: dashed; }
  @media print { body { margin: 12mm; } }
</style>
</head>
<body>
<h1>Acomodo de mesas</h1>
<p class="resumen">${escaparHTML(titulo)} &middot; Familias acomodadas: ${t.familiasAcomodadas} de ${t.familiasTotal} &middot; Lugares ocupados: ${t.lugaresOcupados} de ${t.lugaresTotales}</p>
${tablasHTML}
${sinMesaHTML}
</body>
</html>`;
}
