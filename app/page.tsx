"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import type { Medicion } from "@/lib/db";
import {
  alcance, aMapa, aPluma, concentracion, ESTABILIDADES, estimarEstabilidad, maximo, NIVELES, rumbo, X_MAX, X_MIN,
  type Estabilidad, type Fuente, type Punto,
} from "@/lib/simulation";

const Mapa = dynamic(() => import("@/components/Mapa"), {
  ssr: false,
  loading: () => <p className="p-5 text-mist">Cargando el mapa…</p>,
});
const COLORES: Record<number, string> = { 5: "#fde7a0", 10: "#fbc35a", 25: "#f48a36", 50: "#dc4a2b", 100: "#a81f45", 250: "#5b1152" };

// Estándares de calidad ambiental para aire, promedio de 24 h (D.S. 003-2017-MINAM).
const ECA = { pm25: { nombre: "PM2.5", limite: 50 }, pm10: { nombre: "PM10", limite: 100 } } as const;
type Contaminante = keyof typeof ECA;

interface Escenario extends Fuente {
  origen: Punto;
  receptor: Punto;
  direccion: number;
  contaminante: Contaminante;
}
interface Guardado extends Escenario {
  id: string;
  nombre: string;
  fecha: string;
}

const CUSCO: Punto = [-13.5372, -71.9485];
const INICIAL: Escenario = {
  origen: CUSCO, receptor: aMapa(1500, 150, CUSCO, 120), direccion: 120,
  emision: 10, viento: 3, altura: 20, estabilidad: "D", contaminante: "pm10",
};
const CLAVE = "mis-mapas-escenarios";

const conc = (c: number) => `${c < 0.1 ? "menos de 0.1" : c < 10 ? c.toFixed(1) : Math.round(c).toLocaleString("es-PE")} µg/m³`;
const dist = (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10}\u00a0m` : `${(m / 1000).toFixed(1)}\u00a0km`);

function Deslizador(p: { texto: string; valor: string; min: number; max: number; paso: number; v: number; onV: (v: number) => void; ayuda?: string }) {
  return (
    <label className="block">
      <span className="flex justify-between gap-3">
        <span>{p.texto}</span>
        <strong className="tabular-nums">{p.valor}</strong>
      </span>
      <input type="range" min={p.min} max={p.max} step={p.paso} value={p.v} aria-valuetext={p.valor} onChange={(e) => p.onV(Number(e.target.value))} />
      {p.ayuda && <span className="block text-sm text-mist">{p.ayuda}</span>}
    </label>
  );
}

export default function Home() {
  const [e, setE] = useState<Escenario>(INICIAL);
  const [encuadre, setEncuadre] = useState(0);
  const [guardados, setGuardados] = useState<Guardado[]>([]);
  const [ejemplos, setEjemplos] = useState<Medicion[]>([]);
  const [nombre, setNombre] = useState("");
  const [aviso, setAviso] = useState("");
  const [buscando, setBuscando] = useState(false);

  const poner = (c: Partial<Escenario>) => setE((x) => ({ ...x, ...c }));

  useEffect(() => {
    try {
      const g = JSON.parse(localStorage.getItem(CLAVE) ?? "[]");
      // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage solo existe en el navegador
      if (Array.isArray(g)) setGuardados(g);
    } catch {}
    fetch("/api/mediciones?limit=20")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setEjemplos(d?.mediciones ?? []))
      .catch(() => {});
  }, []);

  const guardarLista = (lista: Guardado[]) => {
    setGuardados(lista);
    try {
      localStorage.setItem(CLAVE, JSON.stringify(lista));
    } catch {
      setAviso("El navegador no permitió guardar.");
    }
  };

  // Al mover la fuente, el punto de control la acompaña.
  const moverOrigen = (origen: Punto) =>
    setE((x) => ({ ...x, origen, receptor: [x.receptor[0] + origen[0] - x.origen[0], x.receptor[1] + origen[1] - x.origen[1]] }));

  const fuente = useMemo<Fuente>(
    () => ({ emision: e.emision, viento: e.viento, altura: e.altura, estabilidad: e.estabilidad }),
    [e.emision, e.viento, e.altura, e.estabilidad]
  );
  const { nombre: siglas, limite } = ECA[e.contaminante];
  const max = useMemo(() => maximo(fuente), [fuente]);
  const supera = useMemo(() => alcance(limite, fuente), [limite, fuente]);
  const [rx, ry] = aPluma(e.receptor, e.origen, e.direccion);
  const fuera = rx < X_MIN || rx > X_MAX;
  const cr = concentracion(rx, ry, fuente);
  const textoR = rx <= 0 ? "no le llega la pluma" : fuera ? "fuera del alcance del modelo" : conc(cr);

  async function vientoActual() {
    setBuscando(true);
    setAviso("");
    try {
      const r = await fetch(
        `https://api.open-meteo.com/v1/forecast?latitude=${e.origen[0].toFixed(3)}&longitude=${e.origen[1].toFixed(3)}` +
          "&current=wind_speed_10m,wind_direction_10m,cloud_cover,shortwave_radiation,is_day&wind_speed_unit=ms"
      );
      if (!r.ok) throw new Error();
      const c = (await r.json()).current;
      const viento = Math.min(15, Math.max(0.5, Math.round(c.wind_speed_10m * 10) / 10));
      const estabilidad = estimarEstabilidad(c.wind_speed_10m, c.shortwave_radiation, c.cloud_cover, c.is_day === 1);
      poner({ viento, direccion: Math.round(c.wind_direction_10m) % 360, estabilidad });
      setEncuadre((n) => n + 1);
      setAviso(
        `Ahora: viento de ${c.wind_speed_10m.toFixed(1)} m/s desde el ${rumbo(c.wind_direction_10m)}, ${c.cloud_cover} % de nubes. Atmósfera estimada: clase ${estabilidad}.`
      );
    } catch {
      setAviso("No se pudo consultar el viento. Intenta de nuevo o ponlo a mano.");
    }
    setBuscando(false);
  }

  const cargar = (x: Partial<Escenario>, texto: string) => {
    poner(x);
    setEncuadre((n) => n + 1);
    setAviso(texto);
    scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <main className="mx-auto max-w-7xl px-4 pb-12 pt-5">
      <a href="https://portafolio-kappa-sooty-41.vercel.app/proyectos" className="text-sm text-forest underline underline-offset-4">
        ← Proyectos de Karsten García
      </a>
      <h1 className="mt-5 font-titulo text-4xl font-semibold tracking-tight sm:text-5xl">Mis Mapas</h1>
      <p className="mb-6 mt-2 max-w-2xl text-quill">
        Simula hacia dónde va el material particulado que sale de una fuente y cuánto llega al suelo. Toca el mapa para mover la
        fuente (F) y arrastra el punto de control (R).
      </p>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_23rem]">
        <div className="space-y-4">
          <div className="h-[58dvh] min-h-80 overflow-hidden rounded-[10px] border border-line lg:h-[34rem]">
            <Mapa
              origen={e.origen} receptor={e.receptor} direccion={e.direccion} fuente={fuente} encuadre={encuadre}
              xMax={max.x} concReceptor={textoR} onOrigen={moverOrigen} onReceptor={(receptor) => poner({ receptor })}
            />
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm" aria-label="Leyenda">
            <span className="text-quill">{siglas} en µg/m³, desde:</span>
            {NIVELES.map((n) => (
              <span key={n} className="flex items-center gap-1.5 tabular-nums">
                <i className="h-4 w-4 rounded-sm border border-black/20" style={{ background: COLORES[n] }} /> {n}
              </span>
            ))}
          </div>

          <section className="panel grid gap-5 sm:grid-cols-3" aria-live="polite" aria-label="Resultados">
            <div>
              <h2 className="text-sm text-quill">Máximo en el suelo</h2>
              <p className="font-titulo text-3xl font-semibold" data-r="max">{conc(max.c)}</p>
              <p className="text-sm text-mist">{max.x <= X_MIN ? `a ${X_MIN} m o menos de la fuente` : `a ${dist(max.x)} de la fuente`}</p>
            </div>
            <div>
              <h2 className="text-sm text-quill">En el punto de control</h2>
              <p className="font-titulo text-3xl font-semibold first-letter:uppercase" data-r="punto">{textoR}</p>
              <p className="text-sm text-mist">a {dist(Math.hypot(rx, ry))} de la fuente</p>
            </div>
            <div>
              <h2 className="text-sm text-quill">Frente al ECA de {siglas}</h2>
              <p className={`font-titulo text-3xl font-semibold ${supera ? "text-mal" : "text-forest"}`} data-r="eca">
                {supera ? `Supera hasta ${supera >= X_MAX ? "más de 10 km" : dist(supera)}` : "No lo supera"}
              </p>
              <p className="text-sm text-mist">Límite: {limite} µg/m³ en 24 h. Solo cuenta esta fuente.</p>
            </div>
          </section>
        </div>

        <section className="panel space-y-5" aria-label="Datos de la simulación">
          <div>
            <button onClick={vientoActual} disabled={buscando} className="btn-principal w-full">
              {buscando ? "Consultando…" : "Usar el viento de ahora"}
            </button>
            <p role="status" className="mt-2 min-h-5 text-sm text-quill">{aviso}</p>
          </div>

          <div className="flex items-center gap-4">
            <svg viewBox="0 0 64 64" className="h-16 w-16 shrink-0" aria-hidden="true">
              <circle cx="32" cy="32" r="29" fill="none" stroke="var(--campo)" strokeWidth="2" />
              <text x="32" y="14" textAnchor="middle" fontSize="10" fill="var(--quill)">N</text>
              <path d="M32 54 24 24l8 5 8-5z" fill="var(--forest)" transform={`rotate(${e.direccion} 32 32)`} />
            </svg>
            <div className="flex-1">
              <Deslizador texto="El viento viene del" valor={`${rumbo(e.direccion)} (${e.direccion}°)`} min={0} max={359} paso={1} v={e.direccion} onV={(direccion) => poner({ direccion })} />
            </div>
          </div>
          <Deslizador texto="Velocidad del viento" valor={`${e.viento.toFixed(1)} m/s`} min={0.5} max={15} paso={0.1} v={e.viento} onV={(viento) => poner({ viento })} />
          <Deslizador texto="Emisión" valor={`${e.emision} g/s`} min={0.5} max={100} paso={0.5} v={e.emision} onV={(emision) => poner({ emision })} />
          <Deslizador texto="Altura de la emisión" valor={`${e.altura} m`} min={0} max={150} paso={1} v={e.altura} onV={(altura) => poner({ altura })} ayuda="Chimenea más lo que sube el humo." />

          <label className="block">
            Estado de la atmósfera
            <select className="campo mt-1" value={e.estabilidad} onChange={(x) => poner({ estabilidad: x.target.value as Estabilidad })}>
              {Object.entries(ESTABILIDADES).map(([k, t]) => (
                <option key={k} value={k}>{k} · {t}</option>
              ))}
            </select>
          </label>
          <label className="block">
            Contaminante
            <select className="campo mt-1" value={e.contaminante} onChange={(x) => poner({ contaminante: x.target.value as Contaminante })}>
              <option value="pm10">PM10</option>
              <option value="pm25">PM2.5</option>
            </select>
          </label>

          <form
            className="border-t border-line pt-4"
            onSubmit={(x) => {
              x.preventDefault();
              const n = nombre.trim() || `Escenario ${guardados.length + 1}`;
              guardarLista([{ ...e, id: crypto.randomUUID(), nombre: n, fecha: new Date().toISOString() }, ...guardados]);
              setNombre("");
              setAviso(`Guardado: ${n}.`);
            }}
          >
            <label htmlFor="nombre">Guardar este escenario</label>
            <div className="mt-1 flex gap-2">
              <input id="nombre" className="campo min-w-0" maxLength={80} value={nombre} onChange={(x) => setNombre(x.target.value)} placeholder="Nombre" />
              <button className="btn">Guardar</button>
            </div>
          </form>
        </section>
      </div>

      <div className="mt-4 grid items-start gap-4 md:grid-cols-2">
        <section className="panel">
          <h2 className="titulo">Tus escenarios</h2>
          <p className="text-sm text-mist">Se guardan solo en este navegador.</p>
          {guardados.length === 0 && <p className="mt-3 text-quill">Todavía no has guardado ninguno.</p>}
          <ul className="mt-3 divide-y divide-line">
            {guardados.map((g) => (
              <li key={g.id} className="flex items-center gap-2 py-2">
                <button onClick={() => cargar(g, `Abierto: ${g.nombre}.`)} className="min-w-0 flex-1 rounded-md p-1 text-left hover:bg-raised">
                  <span className="block truncate font-semibold">{g.nombre}</span>
                  <span className="block text-sm text-mist">{g.emision} g/s · viento {g.viento} m/s del {rumbo(g.direccion)} · clase {g.estabilidad}</span>
                </button>
                <button onClick={() => guardarLista(guardados.filter((x) => x.id !== g.id))} aria-label={`Borrar ${g.nombre}`} className="h-11 w-11 rounded-md text-xl text-mist hover:bg-raised hover:text-mal">×</button>
              </li>
            ))}
          </ul>
        </section>

        {ejemplos.length > 0 && (
          <section className="panel">
            <h2 className="titulo">Registros de ejemplo</h2>
            <p className="text-sm text-mist">Guardados en la base de datos del proyecto. Ábrelos para simular desde ese lugar.</p>
            <ul className="mt-3 divide-y divide-line">
              {ejemplos.map((m) => (
                <li key={m.id} className="py-2">
                  <button
                    onClick={() => {
                      const origen: Punto = [Number(m.lat), Number(m.lng)];
                      cargar(
                        {
                          origen, receptor: aMapa(1500, 150, origen, e.direccion),
                          emision: Math.min(100, Number(m.emision)), viento: Math.min(15, Math.max(0.5, Number(m.viento))),
                        },
                        `Abierto: ${m.ubicacion}.`
                      );
                    }}
                    className="w-full rounded-md p-1 text-left hover:bg-raised"
                  >
                    <span className="block font-semibold">{m.ubicacion}</span>
                    <span className="block text-sm text-mist">PM2.5: {Number(m.pm25)} · PM10: {Number(m.pm10)} µg/m³ · emisión {Number(m.emision)} g/s</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      <details className="panel mt-4">
        <summary className="titulo cursor-pointer">Cómo se calcula</summary>
        <div className="mt-3 max-w-3xl space-y-3 leading-relaxed text-quill">
          <p>
            Usa la pluma gaussiana de Pasquill-Gifford con reflexión en el suelo y los coeficientes de dispersión de Briggs para campo
            abierto:
          </p>
          <p className="overflow-x-auto rounded-md bg-raised p-3 font-mono text-sm text-ink">
            C(x, y, 0) = Q / (π · u · σy · σz) · exp(−y² / 2σy²) · exp(−H² / 2σz²)
          </p>
          <p>
            Q es la emisión, u el viento, H la altura y σy, σz crecen con la distancia según la clase de estabilidad. Supone terreno
            plano y viento constante, y vale entre 100 m y 10 km. En un valle como el del Cusco el resultado es una primera
            aproximación: no reemplaza una medición ni un modelo como AERMOD.
          </p>
          <p>El viento viene de Open-Meteo. Los límites son los ECA para aire del D.S. 003-2017-MINAM.</p>
        </div>
      </details>
    </main>
  );
}
