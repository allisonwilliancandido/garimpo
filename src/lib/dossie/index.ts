import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { avaliar, EM_ANDAMENTO, IDS_CAMPOS, lerCampos, lerFotos, limparCampo, MAX_FOTOS, type CampoId, type Estado, type Origem } from "@/lib/dossie/campos";
import { apagarMidia, salvarMidia } from "@/lib/midia";

/** Quem ainda está em jogo: fechado e descartado não pedem informação. */
const EM_JOGO: Prisma.NegocioWhereInput = { etapa: { notIn: ["FECHADO", "DESCARTADO"] } };
const PEDINDO: Prisma.DossieWhereInput = { estado: "PRECISA", dispensado: false, fase: { notIn: EM_ANDAMENTO }, negocio: EM_JOGO };

export const quantosPedemDados = () => db.dossie.count({ where: PEDINDO });

/** Os que esperam você completar, do mais antigo para o mais novo. */
export async function pedindoDados() {
  const lista = await db.dossie.findMany({ where: PEDINDO, orderBy: { criadoEm: "asc" }, select: { campos: true, logo: true, criadoEm: true, negocio: { select: { id: true, nome: true, cidade: true } } } });
  return lista.map((d) => ({ ...d.negocio, em: d.criadoEm, faltam: avaliar(lerCampos(d.campos), d.logo).essenciais }));
}

export type Mudanca = { campos?: Partial<Record<CampoId, string>>; origem: Origem; logo?: Buffer | null; fotosNovas?: Buffer[]; fotosFora?: string[]; dispensado?: boolean };

/**
 * Grava no raio-x (cria se o negócio é de antes dele existir). Campo ausente fica como está; vazio apaga.
 * O que você informou não é trocado pelo que veio de busca, IA ou agente: volta em `mantidos`.
 */
export async function gravarDossie(negocioId: string, m: Mudanca): Promise<{ estado: Estado; mudou: CampoId[]; mantidos: CampoId[] }> {
  const imagens = [...(m.logo ? [m.logo] : []), ...(m.fotosNovas ?? [])].map((b) => ({ b, mime: tipoDaImagem(b) }));
  if (imagens.some((i) => !i.mime)) throw new ImagemInvalida();
  const novos: string[] = [];
  const guardar = async (b: Buffer) => {
    const nome = await salvarMidia(b, tipoDaImagem(b), "imagem");
    novos.push(nome);
    return nome;
  };
  try {
    const logoNovo = m.logo ? await guardar(m.logo) : m.logo;
    const fotosNovas: string[] = [];
    for (const f of m.fotosNovas ?? []) fotosNovas.push(await guardar(f));
    const r = await db.$transaction(async (t) => {
      const d = await t.dossie.upsert({ where: { negocioId }, update: {}, create: { negocioId } });
      const campos = lerCampos(d.campos);
      const mudou: CampoId[] = [];
      const mantidos: CampoId[] = [];
      for (const id of IDS_CAMPOS) {
        const bruto = m.campos?.[id];
        if (bruto === undefined) continue;
        const valor = limparCampo(id, bruto);
        const antes = campos[id];
        if (valor === (antes?.valor ?? "")) continue;
        if (antes?.origem === "voce" && m.origem !== "voce") {
          mantidos.push(id);
          continue;
        }
        if (valor) campos[id] = { valor, origem: m.origem, em: new Date().toISOString() };
        else delete campos[id];
        mudou.push(id);
      }
      const logo = logoNovo === undefined ? d.logo : logoNovo;
      const tinha = lerFotos(d.fotos);
      const todas = [...tinha.filter((f) => !m.fotosFora?.includes(f)), ...fotosNovas];
      const fotos = todas.slice(0, MAX_FOTOS);
      const { estado } = avaliar(campos, logo);
      await t.dossie.update({ where: { id: d.id }, data: { campos: JSON.stringify(campos), logo, fotos: JSON.stringify(fotos), estado, ...(m.dispensado === undefined ? {} : { dispensado: m.dispensado }) } });
      return { estado, mudou, mantidos, sobras: [...(d.logo && d.logo !== logo ? [d.logo] : []), ...[...tinha, ...fotosNovas].filter((f) => !fotos.includes(f))] };
    });
    await Promise.all(r.sobras.map(apagarSeLivre));
    return { estado: r.estado, mudou: r.mudou, mantidos: r.mantidos };
  } catch (e) {
    // Não gravou: o arquivo ficaria no disco sem dono.
    await Promise.all(novos.map(apagarMidia));
    throw e;
  }
}

/** Imagem que está numa página já feita fica: o que o cliente recebeu não muda. Sai junto quando o negócio é apagado. */
export async function apagarSeLivre(arquivo: string) {
  const usos = await Promise.all([db.previa.count({ where: { html: { contains: arquivo } } }), db.dossie.count({ where: { OR: [{ logo: arquivo }, { fotos: { contains: arquivo } }] } })]);
  if (!usos.some(Boolean)) await apagarMidia(arquivo);
}

export class ImagemInvalida extends Error {}

/** Pelo conteúdo, não pelo que o nome diz. SVG fica de fora: pode carregar script. */
export function tipoDaImagem(b: Buffer): string | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
  return null;
}
