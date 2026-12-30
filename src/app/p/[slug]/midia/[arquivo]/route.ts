import { db } from "@/lib/db";
import { imagensDaPagina, lerMidia } from "@/lib/midia";

export const dynamic = "force-dynamic";

/** Logo e fotos do lead na página dele. Público, mas só abre o que está mesmo nesta página e enquanto ela está no ar. */
export async function GET(_: Request, { params }: { params: Promise<{ slug: string; arquivo: string }> }) {
  const { slug, arquivo } = await params;
  const p = await db.previa.findUnique({ where: { slug }, select: { html: true, status: true, expiraEm: true } });
  const m = p && p.status !== "DESCARTADA" && p.expiraEm > new Date() && imagensDaPagina(p.html).includes(arquivo) ? await lerMidia(arquivo) : null;
  if (!m) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(m.dados), { headers: { "content-type": m.mime, "x-content-type-options": "nosniff", "cache-control": "private, max-age=3600", "x-robots-tag": "noindex", "cross-origin-resource-policy": "cross-origin" } });
}
