import "server-only";

import { createHash } from "node:crypto";
import { cache } from "react";

import { db } from "@/lib/db";
import { definirRegiao, ehIdioma, ehPais, REGIAO_PADRAO, type Idioma, type Regiao } from "@/lib/i18n";
import en from "@/lib/i18n/en.json";
import es from "@/lib/i18n/es.json";

const DICS: Partial<Record<Idioma, Record<string, string>>> = { en, es };
const versoes = new Map<Idioma, string>();
export const dicionario = (i: Idioma) => DICS[i] ?? {};
/** Muda quando o dicionário muda: o navegador guarda para sempre e só baixa de novo na versão nova. */
export function versaoDoDicionario(i: Idioma) {
  if (!versoes.has(i)) versoes.set(i, createHash("sha256").update(JSON.stringify(dicionario(i))).digest("hex").slice(0, 10));
  return versoes.get(i)!;
}

/**
 * Diferente da v0.4 original: não herda a moeda da Stripe. No fork da Fabra a Stripe
 * já convivia com R$ e cada cobrança guarda a própria moeda; herdar marcaria como US$ o que foi fechado em R$.
 */
export async function lerRegiao(): Promise<Regiao> {
  const v = (await db.config.findUnique({ where: { chave: "regiao" } }))?.valor;
  const r = { ...REGIAO_PADRAO, ...(v ? (JSON.parse(v) as Partial<Regiao>) : {}) };
  // Quem hospeda pode mandar no fuso pelo .env; sem isso vale o escolhido na tela.
  return { ...r, fuso: process.env.TZ_NEGOCIO || r.fuso };
}

/** Põe na memória o que está no banco. Roda quando o servidor sobe e a cada página. */
export const carregarRegiao = cache(async (): Promise<Regiao> => {
  const r = await lerRegiao().catch(() => REGIAO_PADRAO);
  definirRegiao(r, DICS);
  return r;
});

const fusoValido = (f: string) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: f });
    return true;
  } catch {
    return false;
  }
};

export async function salvarRegiao(m: Partial<Regiao>): Promise<Regiao> {
  const antes = await lerRegiao();
  const r = { ...antes };
  if (ehIdioma(m.idioma)) r.idioma = m.idioma;
  if (ehPais(m.pais)) {
    // A moeda não acompanha: procurar cliente em outro país não muda em que você cobra.
    r.pais = m.pais;
  }
  if (m.moeda && /^[A-Z]{3}$/.test(m.moeda)) r.moeda = m.moeda;
  if (m.fuso && fusoValido(m.fuso)) r.fuso = m.fuso;
  const valor = JSON.stringify(r);
  await db.config.upsert({ where: { chave: "regiao" }, update: { valor }, create: { chave: "regiao", valor } });
  definirRegiao(r, DICS);
  return r;
}
