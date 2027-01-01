import { createHash, timingSafeEqual } from "crypto";

const digest = (v: string) => createHash("sha256").update(v).digest();

// Guardar y borrar en la base pública exige CLAVE_ADMIN. Si no está configurada, nadie puede.
export function autorizado(req: Request): boolean {
  const secreta = process.env.CLAVE_ADMIN?.trim();
  const clave = req.headers.get("x-clave")?.trim();
  return !!secreta && !!clave && timingSafeEqual(digest(clave), digest(secreta));
}
