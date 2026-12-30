import { dinheiro, local, regiao, tr, tradutor, type Idioma } from "@/lib/i18n";
import "server-only";

import { idiomaDoCliente, paisDoCliente } from "@/lib/cliente-pais";
import { linkParaCliente } from "@/lib/cloudflare-pages";
import { configGeral, enderecoPublico } from "@/lib/config";
import { aleatorio } from "@/lib/cripto";
import { db } from "@/lib/db";
import { lerAnalise } from "@/lib/dossie/campos";
import { LETRAS } from "@/lib/mistura";
import { abreFora } from "@/lib/link-publico";
import { registrarEvento, type Autor } from "@/lib/negocios";
import { IMPLANTACAO, PLANOS, type Moeda } from "@/lib/planos";
import { precoDe, produtoDo, produtoEmFoco } from "@/lib/produtos";
import { temSiteProprio } from "@/lib/site";
import { normalizarNumero } from "@/lib/telefone";
import type { Produto } from "@/generated/prisma/client";

/**
 * A proposta: o que foi observado, o que resolve e quanto custa. O preço sai do catálogo (ou da tabela do CRM Fabra),
 * nunca digitado nem escrito pela IA, e fica congelado na proposta que o cliente recebeu.
 */

export const ehCrmFabra = (p: Pick<Produto, "nome"> | null | undefined) => /\bcrm\s+fabra\b/i.test(p?.nome ?? "");

/** As linhas de preço no idioma do cliente. O CRM Fabra usa a tabela de planos, inclusive a regra do bônus. */
export function linhasDePreco(p: Produto, idioma: Idioma, moeda: Moeda): string[] {
  const t = tradutor(idioma);
  if (!ehCrmFabra(p)) return [precoDe(p, idioma) || t("Preço a combinar")];
  const v = (c: number) => dinheiro(c, moeda, idioma === regiao().idioma ? local() : idioma);
  const linhas = PLANOS.flatMap((x) => {
    const c = x.preco[moeda];
    if (!c) return [];
    if (x.id === "mensal") return [t("Mensal: {0} por mês, sem fidelidade", v(c.mensalidade ?? c.total))];
    if (x.id === "semestral_parcelado") return [t("Semestral parcelado: {0}x de {1} no cartão ({2}), com os juros do cartão por sua conta", c.parcelas ?? 1, v(c.total / (c.parcelas ?? 1)), v(c.total))];
    return [t("Semestral à vista: {0} por {1} meses de uso, sendo {2} pagos e {3} sem cobrança", v(c.total), (c.meses ?? 0) + c.bonusMeses, c.meses ?? 0, c.bonusMeses)];
  });
  return [...linhas, t("Implantação, se quiser que a gente configure: {0}, uma vez só", v(IMPLANTACAO.valor[moeda]))];
}

/** O que sugerir no formulário: a oportunidade provada na análise ou, sem ela, só o que dá para afirmar olhando a ficha. */
export function sugestaoDeProposta(n: { site: string | null; instagram: string | null; produtoId: string | null; pais?: string | null; whatsapp?: string | null; dossie?: { analise: string } | null }) {
  const o = lerAnalise(n.dossie?.analise).oportunidade;
  if (o) return { problema: o.problema, solucao: o.solucao, produtoId: o.produtoId ?? n.produtoId };
  const t = tradutor(idiomaDoCliente(n));
  const problema = temSiteProprio(n.site) ? "" : n.instagram ? t("Hoje quem procura o seu negócio encontra o Instagram e o Google Maps, mas não um site próprio.") : t("Hoje quem procura o seu negócio encontra só o Google Maps, sem um site próprio.");
  return { problema, solucao: "", produtoId: n.produtoId };
}

export async function criarProposta(negocioId: string, d: { produtoId?: string | null; problema: string; solucao?: string }, autor: Autor) {
  const n = await db.negocio.findUnique({ where: { id: negocioId }, include: { previas: { where: { status: { not: "DESCARTADA" }, expiraEm: { gt: new Date() } }, orderBy: { criadoEm: "desc" }, take: 1, select: { id: true, modelo: { select: { slug: true } } } } } });
  if (!n) throw new Error(tr("Negócio não encontrado."));
  const p = d.produtoId ? await db.produto.findFirst({ where: { id: d.produtoId, ativo: true } }) : ((await produtoDo(n)) ?? (await produtoEmFoco()));
  if (!p) throw new Error(tr("Cadastre o que você vende em Produtos."));
  const problema = d.problema.trim().slice(0, 1000);
  if (problema.length < 10) throw new Error(tr("Escreva o que você observou no negócio."));
  const solucao = (d.solucao?.trim() || p.descricao).slice(0, 2000);
  if (!solucao) throw new Error(tr("Escreva como você resolve isso, ou descreva o produto em Produtos."));
  const { validadePreviaDias } = await configGeral();
  const r = await db.proposta.create({
    data: {
      token: aleatorio(18),
      negocioId,
      produtoId: p.id,
      produtoNome: p.nome,
      problema,
      solucao,
      precos: JSON.stringify(linhasDePreco(p, idiomaDoCliente(n), paisDoCliente(n) === "BR" ? "BRL" : "USD")),
      // A vitrine mostra o seu produto; só a página feita para ele entra como demonstração.
      previaId: n.previas[0] && n.previas[0].modelo.slug !== "vitrine" ? n.previas[0].id : null,
      expiraEm: new Date(Date.now() + Math.max(1, validadePreviaDias) * 86_400_000),
    },
  });
  await registrarEvento({ negocioId, ...autor, tipo: "NOTA", texto: tr("Proposta criada: {0}", p.nome) });
  return r;
}

export const linkDaProposta = async (token: string, req?: Request) => `${await enderecoPublico(req)}/proposta/${token}`;

/** Deixa a mensagem com o link pronta na conversa. Nada sai antes de você aprovar. */
export async function levarParaConversa(id: string, autor: Autor) {
  const p = await db.proposta.findUnique({ where: { id }, include: { negocio: { select: { id: true, nome: true, pais: true, whatsapp: true } } } });
  if (!p || p.status === "DESCARTADA" || p.expiraEm < new Date()) throw new Error(tr("Esta proposta venceu ou foi descartada. Crie outra."));
  const link = await linkDaProposta(p.token);
  if (!abreFora(link)) throw new Error(tr("O cliente não consegue abrir este link: configure o endereço público em Conta."));
  const t = tradutor(idiomaDoCliente(p.negocio));
  const respondeu = await db.evento.count({ where: { negocioId: p.negocio.id, tipo: "RESPOSTA_RECEBIDA", automatica: false } });
  await deixarRascunho(p.negocio.id, t("Montei uma proposta para {0}, com o que vi e quanto custa: {1}", p.negocio.nome, link), respondeu ? tr("Proposta. Confira e envie.") : tr("Ele ainda não respondeu, e a proposta mostra o preço. Confira se é a hora."), autor);
  return p.negocio.id;
}

/** Um rascunho por vez: o que já espera a sua aprovação não é trocado. */
export async function deixarRascunho(negocioId: string, texto: string, motivo: string, autor: Autor) {
  const n = await db.negocio.findUnique({ where: { id: negocioId }, select: { conversaPausada: true, etapa: true } });
  if (!n) throw new Error(tr("Negócio não encontrado."));
  if (n.conversaPausada || n.etapa === "DESCARTADO") throw new Error(tr("Conversa parada."));
  if (await db.evento.count({ where: { negocioId, tipo: "RASCUNHO_IA" } })) throw new Error(tr("Já tem um rascunho esperando você nesta conversa. Envie ou descarte antes."));
  await registrarEvento({ negocioId, ...autor, tipo: "RASCUNHO_IA", texto, transcricao: motivo });
}

const e = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** A página da proposta. null = não existe; "expirada" = passou do prazo. */
export async function renderizarProposta(token: string, contarVisita: boolean): Promise<{ html: string | null | "expirada"; idioma: Idioma }> {
  const p = await db.proposta.findUnique({ where: { token }, include: { negocio: true } });
  if (!p || p.status === "DESCARTADA") return { html: null, idioma: regiao().idioma };
  const idioma = idiomaDoCliente(p.negocio);
  if (p.expiraEm < new Date()) return { html: "expirada", idioma };
  if (contarVisita) await db.proposta.update({ where: { id: p.id }, data: { visitas: { increment: 1 }, vistaEm: new Date() } }).catch(() => null);
  const t = tradutor(idioma);
  const [geral, previa] = await Promise.all([configGeral(), p.previaId ? db.previa.findFirst({ where: { id: p.previaId, status: { not: "DESCARTADA" }, expiraEm: { gt: new Date() } }, select: { slug: true, linkPublico: true } }) : null]);
  let precos: string[] = [];
  try {
    precos = (JSON.parse(p.precos) as unknown[]).map(String);
  } catch {
    /* sem preço legível: a seção some */
  }
  const fone = normalizarNumero(geral.meuWhatsapp ?? null);
  const zap = fone ? `https://wa.me/${fone}?text=${encodeURIComponent(t("Oi, vi a proposta para {0} e quero conversar.", p.negocio.nome))}` : "";
  const demo = previa ? await linkParaCliente(previa) : "";
  const crm = ehCrmFabra({ nome: p.produtoNome });
  const l = LETRAS[3];
  const secao = (titulo: string, miolo: string) => `<section><h2>${e(titulo)}</h2>${miolo}</section>`;
  const paragrafos = (x: string) => x.split(/\n+/).filter(Boolean).map((y) => `<p>${e(y)}</p>`).join("");
  const html = `<!doctype html>
<html lang="${idioma}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${e(t("Proposta para {0}", p.negocio.nome))}</title>
<style>${l.css}
:root{--tx:#171a18;--tx2:#59605b;--ln:#d9dcd7;--ac:#1f5c46}*{box-sizing:border-box;margin:0}body{background:#f6f7f4;color:var(--tx);font:18px/1.6 ${l.corpo},system-ui,sans-serif;overflow-wrap:break-word}
main{max-width:720px;margin:0 auto;padding:clamp(40px,9vw,96px) 22px 64px}h1{font-size:clamp(34px,7vw,58px);line-height:1.04;letter-spacing:-.04em;font-weight:600;text-wrap:balance}.para{margin-bottom:14px;color:var(--tx2);font-weight:600}
section{margin-top:44px;padding-top:26px;border-top:1px solid var(--ln)}h2{font-size:21px;font-weight:600;letter-spacing:-.02em;margin-bottom:10px}p+p{margin-top:12px}ul{list-style:none;padding:0}li{padding:13px 0;border-bottom:1px solid var(--ln)}li:last-child{border:0}
.obs{margin-top:14px;font-size:16px;color:var(--tx2)}.b{display:inline-flex;align-items:center;justify-content:center;min-height:54px;padding:0 26px;border-radius:14px;font-weight:600;text-decoration:none}.b1{background:var(--ac);color:#fff}.b2{box-shadow:inset 0 0 0 1.5px #a9b0aa;color:var(--tx)}.b:focus-visible{outline:3px solid var(--ac);outline-offset:3px}.fim{margin-top:44px}footer{margin-top:56px;font-size:15px;color:var(--tx2)}@media(max-width:520px){.b{width:100%}}</style>
</head>
<body><main>
<p class="para">${e(t("Proposta para {0}", p.negocio.nome))}</p>
<h1>${e(p.produtoNome)}</h1>
${secao(t("O que vimos"), paragrafos(p.problema))}
${secao(t("O que propomos"), paragrafos(p.solucao))}
${demo ? secao(t("Uma demonstração já pronta"), `<p>${e(t("Montamos uma página de exemplo para você ver como ficaria."))}</p><p><a class="b b2" href="${e(demo)}" target="_blank" rel="noopener">${e(t("Ver a página"))}</a></p>${crm ? `<p class="obs">${e(t("A página fica sem custo para quem assina o CRM Fabra, em qualquer plano. Sem a assinatura, ela é só demonstração. O domínio é seu e por sua conta."))}</p>` : ""}`) : ""}
${precos.length ? secao(t("Quanto custa"), `<ul>${precos.map((x) => `<li>${e(x)}</li>`).join("")}</ul>`) : ""}
${zap ? `<p class="fim"><a class="b b1" href="${e(zap)}" target="_blank" rel="noopener">${e(t("Conversar no WhatsApp"))}</a></p>` : ""}
<footer><p>${e(t("Vale até {0}.", p.expiraEm.toLocaleDateString(idioma === regiao().idioma ? local() : idioma)))}</p></footer>
</main></body>
</html>`;
  return { html, idioma };
}
