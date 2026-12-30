import { z } from "zod";

import { autorDe, corpo, ErroApi, ok, rota } from "@/lib/api";
import { db } from "@/lib/db";
import { criarProposta, linkDaProposta } from "@/lib/propostas";

export const dynamic = "force-dynamic";

const existe = async (id: string) => {
  if (!(await db.negocio.count({ where: { id } }))) throw new ErroApi(404, "nao_encontrado", "Negócio não encontrado.");
};
const saida = async (p: Awaited<ReturnType<typeof criarProposta>>, req: Request) => ({ id: p.id, produto: p.produtoNome, problema: p.problema, solucao: p.solucao, precos: JSON.parse(p.precos), status: p.status, visitas: p.visitas, expiraEm: p.expiraEm, link: await linkDaProposta(p.token, req) });

export const GET = rota<{ id: string }>(async (req, _, { id }) => {
  await existe(id);
  return ok({ propostas: await Promise.all((await db.proposta.findMany({ where: { negocioId: id }, orderBy: { criadoEm: "desc" } })).map((p) => saida(p, req))) });
});

/** O preço não entra no corpo: sai sempre do catálogo. */
export const POST = rota<{ id: string }>(async (req, quem, { id }) => {
  const d = await corpo(req, z.strictObject({ produtoId: z.string().min(1).nullish(), problema: z.string().trim().min(10).max(1000), solucao: z.string().trim().max(2000).optional() }));
  await existe(id);
  try {
    return ok({ proposta: await saida(await criarProposta(id, d, autorDe(quem)), req) }, 201);
  } catch (e) {
    throw new ErroApi(400, "proposta_invalida", e instanceof Error ? e.message : String(e));
  }
});
