import { z } from "zod";

import { corpo, ErroApi, ok, rota } from "@/lib/api";
import { criarCobranca } from "@/lib/checkout";
import { enderecoPublico } from "@/lib/config";
import { db } from "@/lib/db";
import { MOEDAS } from "@/lib/i18n";
import { itensDoPlano } from "@/lib/planos";

export const dynamic = "force-dynamic";

export const GET = rota(async (req) => {
  const u = new URL(req.url).searchParams;
  const base = await enderecoPublico(req);
  const cs = await db.cobranca.findMany({ where: { ...(u.get("status") ? { status: u.get("status")! } : {}), ...(u.get("negocioId") ? { negocioId: u.get("negocioId")! } : {}) }, orderBy: { criadoEm: "desc" }, take: 100 });
  return ok({ cobrancas: cs.map((c) => ({ ...c, link: `${base}/pagar/${c.token}` })) });
});

const comum = { negocioId: z.string().nullish(), produtoId: z.string().nullish(), email: z.string().email().nullish(), nomeCliente: z.string().max(120).nullish(), validadeDias: z.number().int().min(1).max(90).default(7) };

export const POST = rota(async (req, quem) => {
  const d = await corpo(
    req,
    z.union([
      // Plano da tabela (GET /api/v1/planos): valor, parcelas e recorrência vêm da tabela.
      z.object({ ...comum, plano: z.enum(["mensal", "semestral_parcelado", "semestral_a_vista"]), moeda: z.enum(["BRL", "USD"]).default("BRL"), implantacao: z.boolean().default(false) }),
      z.object({ ...comum, plano: z.undefined().optional(), titulo: z.string().trim().min(2).max(200), valor: z.number().int().min(100), moeda: z.string().refine((m) => MOEDAS.includes(m), "moeda desconhecida").optional(), descricao: z.string().max(1000).nullish() }),
    ]),
  );
  try {
    const agenteNome = quem.tipo === "chave" ? quem.nome : null;
    if (d.plano) {
      const { plano, moeda, implantacao, ...resto } = d;
      const criadas = [];
      // A implantação não leva produto: senão a mensagem de pós-venda e o estoque contariam duas vezes.
      for (const it of itensDoPlano(plano, moeda, implantacao)) criadas.push(await criarCobranca({ ...resto, ...it, ...(it.planoId === "implantacao" ? { produtoId: null } : {}), agenteNome }, req));
      return ok({ cobrancas: criadas.map((c) => ({ id: c.id, token: c.token, status: c.status, valor: c.valor, moeda: c.moeda, tipo: c.tipo, titulo: c.titulo, provedor: c.provedor, link: c.link })) }, 201);
    }
    const c = await criarCobranca({ ...d, agenteNome }, req);
    return ok({ cobranca: { id: c.id, token: c.token, status: c.status, valor: c.valor, moeda: c.moeda, provedor: c.provedor }, link: c.link }, 201);
  } catch (e) {
    throw new ErroApi(400, "checkout_falhou", e instanceof Error ? e.message : String(e));
  }
});
