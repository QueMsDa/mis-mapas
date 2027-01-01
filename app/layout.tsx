import type { Metadata } from "next";
import "leaflet/dist/leaflet.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Mis Mapas · Dispersión de Contaminantes",
  description: "Simula cómo se dispersa una emisión en el aire con el modelo de pluma gaussiana de Pasquill-Gifford y el viento del momento",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
