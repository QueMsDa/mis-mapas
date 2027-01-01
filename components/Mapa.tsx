"use client";

import L from "leaflet";
import { useEffect, useMemo } from "react";
import { CircleMarker, MapContainer, Marker, Polygon, ScaleControl, TileLayer, Tooltip, useMap, useMapEvents } from "react-leaflet";
import { aMapa, contorno, NIVELES, type Fuente, type Punto } from "@/lib/simulation";

export const COLORES: Record<number, string> = { 5: "#fde7a0", 10: "#fbc35a", 25: "#f48a36", 50: "#dc4a2b", 100: "#a81f45", 250: "#5b1152" };

const icono = (clase: string, letra: string, t = 30) =>
  L.divIcon({ className: `marca ${clase}`, html: letra, iconSize: [t, t], iconAnchor: [t / 2, t / 2] });
const FUENTE = icono("marca-fuente", "F");
const RECEPTOR = icono("marca-receptor", "R");

interface Props {
  origen: Punto;
  receptor: Punto;
  direccion: number;
  fuente: Fuente;
  encuadre: number;
  xMax: number;
  concReceptor: string;
  onOrigen: (p: Punto) => void;
  onReceptor: (p: Punto) => void;
}

function Eventos({ onClick }: { onClick: (p: Punto) => void }) {
  useMapEvents({ click: (e) => onClick([e.latlng.lat, e.latlng.lng]) });
  return null;
}

// Solo encuadra cuando se pide, para no mover el mapa mientras se usa.
function Encuadrar({ n, origen, direccion }: { n: number; origen: Punto; direccion: number }) {
  const map = useMap();
  useEffect(() => {
    map.fitBounds(L.latLngBounds([origen, aMapa(3500, 900, origen, direccion), aMapa(3500, -900, origen, direccion)]), { padding: [30, 30] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [n, map]);
  return null;
}

export default function Mapa(p: Props) {
  const capas = useMemo(
    () => NIVELES.map((n) => ({ n, puntos: contorno(n, p.fuente, p.origen, p.direccion) })).filter((c) => c.puntos.length),
    [p.fuente, p.origen, p.direccion]
  );
  const arrastre = (f: (x: Punto) => void) => ({
    drag: (e: L.LeafletEvent) => {
      const { lat, lng } = (e.target as L.Marker).getLatLng();
      f([lat, lng]);
    },
  });

  return (
    <MapContainer center={p.origen} zoom={13} style={{ width: "100%", height: "100%" }}>
      <TileLayer
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
      />
      <ScaleControl imperial={false} />
      <Eventos onClick={p.onOrigen} />
      <Encuadrar n={p.encuadre} origen={p.origen} direccion={p.direccion} />
      {capas.map(({ n, puntos }) => (
        <Polygon
          key={n}
          positions={puntos}
          interactive={false}
          pathOptions={{ color: COLORES[n], weight: 1.5, fillColor: COLORES[n], fillOpacity: 0.42 }}
        />
      ))}
      <CircleMarker
        center={aMapa(p.xMax, 0, p.origen, p.direccion)}
        radius={5}
        pathOptions={{ color: "#fff", weight: 2, fillColor: "#1b2017", fillOpacity: 1 }}
      >
        <Tooltip>Punto de máxima concentración</Tooltip>
      </CircleMarker>
      <Marker position={p.origen} icon={FUENTE} draggable eventHandlers={arrastre(p.onOrigen)} title="Fuente de emisión" alt="Fuente de emisión">
        <Tooltip>Fuente: arrástrala o toca el mapa</Tooltip>
      </Marker>
      <Marker position={p.receptor} icon={RECEPTOR} draggable eventHandlers={arrastre(p.onReceptor)} title="Punto de control" alt="Punto de control">
        <Tooltip>Punto de control: {p.concReceptor}</Tooltip>
      </Marker>
    </MapContainer>
  );
}
