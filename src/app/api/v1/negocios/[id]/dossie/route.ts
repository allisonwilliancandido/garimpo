import { z } from "zod";

import { autorDe, corpo, ErroApi, ok, rota } from "@/lib/api";
import { db } from "@/lib/db";
import { gravarDossie } from "@/lib/dossie";
import { avaliar, IDS_CAMPOS, lerAnalise, lerCampos, lerFontes, lerFotos, MAX_CAMPO, type CampoId } from "@/lib/dossie/campos";
import { urlMidia } from "@/lib/midia";
import { registrarEvento } from "@/lib/negocios";
import { perfilInstagram } from "@/lib/site";

export const dynamic = "force-dynamic";

async function ficha(id: string) {
  const n = await db.negocio.findUnique({ where: { id }, select: { instagram: true, dossie: true } });
  if (!n) throw new ErroApi(404, "nao_encontrado", "Negócio não encontrado.");
  const campos = lerCampos(n.dossie?.campos);
  const { estado, essenciais, outros } = avaliar(campos, n.dossie?.logo);
  const { assinatura: _, ...analise } = lerAnalise(n.dossie?.analise);
  return { fase: n.dossie?.fase ?? "PARADA", aviso: n.dossie?.aviso ?? null, candidatosInstagram: lerFontes(n.dossie?.fontes).candidatos ?? [], analise, estado, dispensado: n.dossie?.dispensado ?? false, instagram: n.instagram, campos, logo: urlMidia(n.dossie?.logo), fotos: lerFotos(n.dossie?.fotos).map(urlMidia), falta: { essencial: essenciais, outros } };
}

export const GET = rota<{ id: string }>(async (_, __, { id }) => ok({ dossie: await ficha(id) }));

const campo = z.string().max(MAX_CAMPO).optional();
const esquema = z.object({
  campos: z.strictObject(Object.fromEntries(IDS_CAMPOS.map((c) => [c, campo])) as Record<CampoId, typeof campo>).default({}),
  /** O agente leu em algum lugar (encontrado) ou concluiu sozinho (ia). */
  origem: z.enum(["encontrado", "ia"]).default("ia"),
  instagram: z.string().trim().max(200).optional(),
});

export const PATCH = rota<{ id: string }>(async (req, quem, { id }) => {
  const d = await corpo(req, esquema);
  await ficha(id);
  const instagram = d.instagram ? perfilInstagram(d.instagram) : undefined;
  if (instagram === null) throw new ErroApi(400, "instagram_invalido", "Use @perfil ou o link do perfil.");
  const r = await gravarDossie(id, { campos: d.campos, origem: quem.tipo === "painel" ? "voce" : d.origem });
  if (instagram) await db.negocio.update({ where: { id }, data: { instagram } });
  if (r.mudou.length) await registrarEvento({ negocioId: id, ...autorDe(quem), tipo: "NOTA", texto: `Raio-X atualizado: ${r.mudou.join(", ")}` });
  return ok({ dossie: await ficha(id), mantidos: r.mantidos });
});
