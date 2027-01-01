// Pluma gaussiana con reflexión en el suelo y coeficientes de Briggs para campo abierto.
// Válido para terreno plano, entre 100 m y 10 km de la fuente.

export type Estabilidad = "A" | "B" | "C" | "D" | "E" | "F";

export const ESTABILIDADES: Record<Estabilidad, string> = {
  A: "Muy inestable: sol fuerte y poco viento",
  B: "Inestable: sol moderado",
  C: "Algo inestable: sol débil o más viento",
  D: "Neutra: nublado o viento fuerte",
  E: "Algo estable: noche con nubes",
  F: "Estable: noche despejada y poco viento",
};

export interface Fuente {
  emision: number; // g/s
  viento: number; // m/s
  altura: number; // m, altura efectiva de la emisión
  estabilidad: Estabilidad;
}

export const X_MIN = 100;
export const X_MAX = 10_000;
export const NIVELES = [5, 10, 25, 50, 100, 250] as const; // µg/m³
const M_POR_GRADO = 111_320;

export function sigmas(x: number, e: Estabilidad): [number, number] {
  const r = (1 + 0.0001 * x) ** -0.5;
  switch (e) {
    case "A": return [0.22 * x * r, 0.2 * x];
    case "B": return [0.16 * x * r, 0.12 * x];
    case "C": return [0.11 * x * r, 0.08 * x * (1 + 0.0002 * x) ** -0.5];
    case "D": return [0.08 * x * r, 0.06 * x * (1 + 0.0015 * x) ** -0.5];
    case "E": return [0.06 * x * r, (0.03 * x) / (1 + 0.0003 * x)];
    case "F": return [0.04 * x * r, (0.016 * x) / (1 + 0.0003 * x)];
  }
}

// Concentración a nivel del suelo en µg/m³. x: a favor del viento; y: de costado (m).
export function concentracion(x: number, y: number, f: Fuente): number {
  if (x <= 0) return 0;
  const [sy, sz] = sigmas(x, f.estabilidad);
  return (
    ((f.emision * 1e6) / (Math.PI * f.viento * sy * sz)) *
    Math.exp(-(y * y) / (2 * sy * sy)) *
    Math.exp(-(f.altura * f.altura) / (2 * sz * sz))
  );
}

const PASOS = Array.from({ length: 241 }, (_, i) => X_MIN * (X_MAX / X_MIN) ** (i / 240));

export function maximo(f: Fuente) {
  let mejor = { x: X_MIN, c: 0 };
  for (const x of PASOS) {
    const c = concentracion(x, 0, f);
    if (c > mejor.c) mejor = { x, c };
  }
  return mejor;
}

// Última distancia en la que se supera un nivel; null si nunca se supera.
export function alcance(nivel: number, f: Fuente): number | null {
  let hasta: number | null = null;
  for (const x of PASOS) if (concentracion(x, 0, f) >= nivel) hasta = x;
  return hasta;
}

export type Punto = [number, number];

// El viento se nombra por el lugar de donde viene; la pluma va hacia el lado contrario.
export function aMapa(x: number, y: number, [lat, lng]: Punto, direccion: number): Punto {
  const r = ((direccion + 180) * Math.PI) / 180;
  const norte = x * Math.cos(r) - y * Math.sin(r);
  const este = x * Math.sin(r) + y * Math.cos(r);
  return [lat + norte / M_POR_GRADO, lng + este / (M_POR_GRADO * Math.cos((lat * Math.PI) / 180))];
}

export function aPluma([lat, lng]: Punto, origen: Punto, direccion: number): [number, number] {
  const r = ((direccion + 180) * Math.PI) / 180;
  const norte = (lat - origen[0]) * M_POR_GRADO;
  const este = (lng - origen[1]) * M_POR_GRADO * Math.cos((origen[0] * Math.PI) / 180);
  return [norte * Math.cos(r) + este * Math.sin(r), -norte * Math.sin(r) + este * Math.cos(r)];
}

// Contorno exacto de un nivel: en cada distancia se despeja el ancho de la pluma.
export function contorno(nivel: number, f: Fuente, origen: Punto, direccion: number): Punto[] {
  const a: Punto[] = [];
  const b: Punto[] = [];
  for (const x of PASOS) {
    const c = concentracion(x, 0, f);
    if (c < nivel) continue;
    const y = sigmas(x, f.estabilidad)[0] * Math.sqrt(2 * Math.log(c / nivel));
    a.push(aMapa(x, y, origen, direccion));
    b.push(aMapa(x, -y, origen, direccion));
  }
  return a.length > 1 ? [...a, ...b.reverse()] : [];
}

// Clase de Pasquill a partir del tiempo actual (tabla de Turner simplificada).
export function estimarEstabilidad(viento: number, radiacion: number, nubes: number, deDia: boolean): Estabilidad {
  const i = viento < 2 ? 0 : viento < 3 ? 1 : viento < 5 ? 2 : viento < 6 ? 3 : 4;
  if (deDia) {
    if (radiacion > 700) return (["A", "A", "B", "C", "C"] as const)[i];
    if (radiacion > 350) return (["A", "B", "B", "C", "D"] as const)[i];
    return (["B", "C", "C", "D", "D"] as const)[i];
  }
  return nubes >= 50 ? (["E", "E", "D", "D", "D"] as const)[i] : (["F", "F", "E", "D", "D"] as const)[i];
}

const RUMBOS = ["norte", "noreste", "este", "sureste", "sur", "suroeste", "oeste", "noroeste"];
export const rumbo = (g: number) => RUMBOS[Math.round((((g % 360) + 360) % 360) / 45) % 8];
