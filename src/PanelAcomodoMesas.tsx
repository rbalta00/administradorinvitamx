// Panel de acomodo de mesas dentro de la pestaña "Lista de invitados" del editor (2026-11-29).
// Toda la lógica de datos vive en src/acomodoMesas.ts; este componente solo presenta y llama a
// los handlers que le pasa App.tsx. Solo se renderiza cuando la invitación tiene pases activos.
import { useEffect, useState } from "react";
import { MesaSalon, InvitadoDatos, LUGARES_MESA_DEFAULT, resumenAcomodo } from "./acomodoMesas";

interface Props {
  mesas: MesaSalon[];
  invitados: InvitadoDatos[];
  onCrearMesas: (cantidad: number, lugares: number) => void;
  /** Devuelve un mensaje de error (string) o null si se guardó. */
  onRenombrarMesa: (index: number, nombre: string) => string | null;
  onCambiarLugares: (index: number, lugares: number) => string | null;
  onBorrarMesa: (index: number) => void;
  onAsignarFamilia: (indexInvitado: number, nombreMesa: string) => void;
  onImprimir: () => void;
}

const inputClase = "px-2 py-1.5 bg-white border border-slate-200 rounded-md text-xs text-slate-800 outline-none focus:border-indigo-500";

/** Fila editable de una mesa: nombre y lugares se guardan al salir del campo (onBlur). */
function FilaMesaEditable({
  mesa,
  onRenombrar,
  onCambiarLugares,
  onBorrar
}: {
  mesa: MesaSalon;
  onRenombrar: (nombre: string) => string | null;
  onCambiarLugares: (lugares: number) => string | null;
  onBorrar: () => void;
}) {
  const [nombre, setNombre] = useState(mesa.nombre);
  const [lugares, setLugares] = useState(String(mesa.lugares));
  const [error, setError] = useState<string | null>(null);

  // Si la mesa cambia desde afuera (alta, borrado, otra fila), el borrador se alinea con ella.
  useEffect(() => {
    setNombre(mesa.nombre);
    setLugares(String(mesa.lugares));
  }, [mesa.nombre, mesa.lugares]);

  const guardarNombre = () => {
    if (nombre.trim() === mesa.nombre) return;
    const err = onRenombrar(nombre);
    setError(err);
    if (err) setNombre(mesa.nombre);
  };

  const guardarLugares = () => {
    const n = Math.floor(Number(lugares));
    if (n === mesa.lugares) return;
    const err = onCambiarLugares(n);
    setError(err);
    if (err) setLugares(String(mesa.lugares));
  };

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-1.5">
        <input
          type="text"
          value={nombre}
          maxLength={40}
          onChange={(e) => setNombre(e.target.value)}
          onBlur={guardarNombre}
          onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
          className={`${inputClase} flex-1 min-w-0 font-bold`}
          aria-label="Nombre de la mesa"
        />
        <input
          type="number"
          min={1}
          max={50}
          value={lugares}
          onChange={(e) => setLugares(e.target.value)}
          onBlur={guardarLugares}
          onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
          className={`${inputClase} w-16 text-center`}
          aria-label="Lugares de la mesa"
          title="Lugares (asientos) de esta mesa"
        />
        <button
          type="button"
          onClick={onBorrar}
          className="px-2 py-1.5 text-[10px] font-bold text-rose-600 hover:bg-rose-50 rounded-md transition cursor-pointer"
          title="Borrar esta mesa"
        >
          Borrar
        </button>
      </div>
      {error && <p className="text-[10px] text-rose-600">{error}</p>}
    </div>
  );
}

/** Selector de mesa para una familia. Si su texto de mesa ya no coincide con ninguna mesa
 *  (dato escrito a mano antes de este panel), aparece como opción aparte para no perderlo. */
function SelectorMesaFamilia({
  valorActual,
  mesas,
  onCambiar
}: {
  valorActual: string;
  mesas: MesaSalon[];
  onCambiar: (nombreMesa: string) => void;
}) {
  const coincide = mesas.some(m => m.nombre === valorActual);
  return (
    <select
      value={valorActual}
      onChange={(e) => onCambiar(e.target.value)}
      className={`${inputClase} max-w-[170px]`}
      aria-label="Mesa de esta familia"
    >
      <option value="">Sin mesa</option>
      {!coincide && valorActual && <option value={valorActual}>{valorActual} (texto anterior)</option>}
      {mesas.map((m, i) => <option key={i} value={m.nombre}>{m.nombre}</option>)}
    </select>
  );
}

export default function PanelAcomodoMesas({
  mesas,
  invitados,
  onCrearMesas,
  onRenombrarMesa,
  onCambiarLugares,
  onBorrarMesa,
  onAsignarFamilia,
  onImprimir
}: Props) {
  const [cantidadNueva, setCantidadNueva] = useState(3);
  const [lugaresNuevos, setLugaresNuevos] = useState(LUGARES_MESA_DEFAULT);
  const resumen = resumenAcomodo({ mesas, invitados });
  const { totales } = resumen;

  return (
    <div className="mt-8 pt-6 border-t border-slate-200 space-y-5">
      <div>
        <h3 className="text-sm font-semibold text-indigo-600 mb-1">🪑 Acomodo de mesas</h3>
        <p className="text-xs text-slate-500">
          Define las mesas del salón y asigna cada familia a su mesa. Las familias se cuentan por sus pases:
          una mesa con más lugares ocupados que su capacidad se marca en rojo (es un aviso, no un bloqueo).
        </p>
      </div>

      {/* Contadores generales */}
      <div className="grid grid-cols-2 gap-2">
        <div className="p-3 bg-white border border-slate-200 rounded-lg">
          <span className="block text-[10px] uppercase font-bold text-slate-400">Familias acomodadas</span>
          <span className="block text-lg font-bold text-slate-800">{totales.familiasAcomodadas} / {totales.familiasTotal}</span>
        </div>
        <div className="p-3 bg-white border border-slate-200 rounded-lg">
          <span className="block text-[10px] uppercase font-bold text-slate-400">Lugares del salón ocupados</span>
          <span className="block text-lg font-bold text-slate-800">{totales.lugaresOcupados} / {totales.lugaresTotales}</span>
        </div>
      </div>

      {/* Alta rápida */}
      <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
        <span className="block text-[11px] uppercase font-bold text-slate-500">Crear mesas</span>
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
          <input
            type="number"
            min={1}
            max={50}
            value={cantidadNueva}
            onChange={(e) => setCantidadNueva(parseInt(e.target.value, 10) || 1)}
            className={`${inputClase} w-16 text-center`}
            aria-label="Cantidad de mesas a crear"
          />
          <span>mesas de</span>
          <input
            type="number"
            min={1}
            max={50}
            value={lugaresNuevos}
            onChange={(e) => setLugaresNuevos(parseInt(e.target.value, 10) || 1)}
            className={`${inputClase} w-16 text-center`}
            aria-label="Lugares por mesa"
          />
          <span>lugares</span>
          <button
            type="button"
            onClick={() => onCrearMesas(cantidadNueva, lugaresNuevos)}
            className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg transition cursor-pointer"
          >
            Crear {cantidadNueva} {cantidadNueva === 1 ? "mesa" : "mesas"}
          </button>
        </div>
      </div>

      {/* Imprimir */}
      <div className="flex justify-end">
        <button
          type="button"
          onClick={onImprimir}
          className="px-3 py-1.5 bg-white hover:bg-slate-50 text-indigo-600 border border-indigo-200 text-xs font-semibold rounded-lg transition cursor-pointer"
        >
          🖨️ Imprimir acomodo
        </button>
      </div>

      {/* Tarjetas por mesa */}
      {resumen.tablas.length === 0 ? (
        <p className="text-xs text-slate-500 italic">Aún no hay mesas. Crea las mesas del salón arriba para empezar a acomodar familias.</p>
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {resumen.tablas.map((tabla, i) => (
            <div
              key={i}
              className={`p-3 rounded-lg border space-y-2 ${tabla.sobrecupo > 0 ? "bg-rose-50 border-rose-300" : "bg-white border-slate-200"}`}
            >
              <FilaMesaEditable
                mesa={mesas[i]}
                onRenombrar={(nombre) => onRenombrarMesa(i, nombre)}
                onCambiarLugares={(l) => onCambiarLugares(i, l)}
                onBorrar={() => onBorrarMesa(i)}
              />
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-bold text-slate-700">{tabla.ocupados} de {tabla.lugares} lugares ocupados</span>
                {tabla.sobrecupo > 0 && (
                  <span className="font-bold text-rose-600">⚠️ se pasa por {tabla.sobrecupo} {tabla.sobrecupo === 1 ? "lugar" : "lugares"}</span>
                )}
              </div>
              {tabla.familias.length === 0 ? (
                <p className="text-[11px] text-slate-400 italic">Sin familias sentadas aquí.</p>
              ) : (
                <ul className="space-y-1">
                  {tabla.familias.map(f => (
                    <li key={f.indice} className="flex items-center justify-between gap-2 text-xs text-slate-700">
                      <span className="truncate">{f.nombre || "(sin nombre)"} <span className="text-slate-400">· {f.pases} {f.pases === 1 ? "pase" : "pases"}</span></span>
                      <SelectorMesaFamilia
                        valorActual={mesas[i].nombre}
                        mesas={mesas}
                        onCambiar={(nombreMesa) => onAsignarFamilia(f.indice, nombreMesa)}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Sin mesa: SIEMPRE visible, para que ninguna familia quede fuera sin darse cuenta */}
      <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg space-y-2">
        <span className="block text-[11px] uppercase font-bold text-amber-700">
          Familias sin mesa ({resumen.sinMesa.length})
        </span>
        {resumen.sinMesa.length === 0 ? (
          <p className="text-[11px] text-amber-700">Todas las familias ya tienen mesa. ✅</p>
        ) : (
          <ul className="space-y-1">
            {resumen.sinMesa.map(f => (
              <li key={f.indice} className="flex items-center justify-between gap-2 text-xs text-slate-700">
                <span className="truncate">{f.nombre || "(sin nombre)"} <span className="text-slate-400">· {f.pases} {f.pases === 1 ? "pase" : "pases"}</span></span>
                <SelectorMesaFamilia
                  valorActual={f.mesaSuelta}
                  mesas={mesas}
                  onCambiar={(nombreMesa) => onAsignarFamilia(f.indice, nombreMesa)}
                />
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
