"use server";

import { tr, tradutor } from "@/lib/i18n";
import { revalidatePath } from "next/cache";

import type { Resultado } from "@/components/cliente";
import { db } from "@/lib/db";
import { gravarDossie, ImagemInvalida, tipoDaImagem } from "@/lib/dossie";
import { lerMaterialEnviado } from "@/lib/dossie/analise";
import { decidirPerfil, pedirColeta } from "@/lib/dossie/coleta";
import { CAMPOS, IDS_CAMPOS, lerAnalise, type CampoId } from "@/lib/dossie/campos";
import { idiomaDoCliente } from "@/lib/cliente-pais";
import { registrarEvento } from "@/lib/negocios";
import { criarProposta, deixarRascunho, levarParaConversa } from "@/lib/propostas";
import { exigirUsuario } from "@/lib/sessao";
import { perfilInstagram } from "@/lib/site";

const MAX_IMAGEM = 5_000_000;
const arquivos = (f: FormData, k: string) => f.getAll(k).filter((x): x is File => x instanceof File && x.size > 0);
const bytes = async (a: File) => Buffer.from(await a.arrayBuffer());

function atualizar(id: string) {
  revalidatePath(`/negocios/${id}`);
  // O número no menu aparece em toda tela.
  revalidatePath("/", "layout");
}

export async function salvarDossie(negocioId: string, _: Resultado, f: FormData): Promise<Resultado> {
  const u = await exigirUsuario();
  const n = await db.negocio.findUnique({ where: { id: negocioId }, select: { instagram: true } });
  if (!n) return { ok: false, mensagem: tr("Negócio não encontrado.") };
  const digitado = String(f.get("instagram") ?? "").trim();
  const instagram = digitado ? perfilInstagram(digitado) : null;
  if (digitado && !instagram) return { ok: false, mensagem: tr("Não reconheci esse Instagram. Use @perfil ou o link do perfil.") };
  const [logo] = arquivos(f, "logo");
  const fotos = arquivos(f, "fotos");
  if ([logo, ...fotos].some((a) => a && a.size > MAX_IMAGEM)) return { ok: false, mensagem: tr("Cada imagem pode ter até 5 MB.") };
  const campos: Partial<Record<CampoId, string>> = {};
  for (const id of IDS_CAMPOS) if (f.has(id)) campos[id] = String(f.get(id));
  try {
    const r = await gravarDossie(negocioId, {
      campos,
      origem: "voce",
      logo: logo ? await bytes(logo) : f.get("semLogo") === "on" ? null : undefined,
      fotosNovas: await Promise.all(fotos.map(bytes)),
      fotosFora: f.getAll("fotoFora").map(String),
    });
    if (f.has("instagram") && instagram !== n.instagram) await db.negocio.update({ where: { id: negocioId }, data: { instagram } });
    if (r.mudou.length) await registrarEvento({ negocioId, agente: "VOCE", agenteNome: u.nome, tipo: "NOTA", texto: tr("Raio-X atualizado: {0}", CAMPOS.filter((c) => r.mudou.includes(c.id)).map((c) => c.nome.toLowerCase()).join(", ")) });
    atualizar(negocioId);
    return { ok: true, mensagem: r.estado === "PRECISA" ? tr("Salvo. Ainda falta o essencial.") : tr("Salvo.") };
  } catch (e) {
    return { ok: false, mensagem: e instanceof ImagemInvalida ? tr("Use imagens JPG, PNG ou WebP.") : e instanceof Error ? e.message : String(e) };
  }
}

/** Seguir com a página genérica, ou voltar a pedir as informações. */
export async function dispensarDossie(negocioId: string, dispensado: boolean) {
  await exigirUsuario();
  if (!(await db.negocio.count({ where: { id: negocioId } }))) return;
  await gravarDossie(negocioId, { origem: "voce", dispensado });
  atualizar(negocioId);
}

const falha = (e: unknown): NonNullable<Resultado> => ({ ok: false, mensagem: e instanceof Error ? e.message : String(e) });

/** Procurar (ou procurar de novo) site, Instagram e análise. */
export async function buscarDossie(negocioId: string, _: Resultado, __: FormData): Promise<Resultado> {
  await exigirUsuario();
  try {
    if (!(await pedirColeta(negocioId))) return { ok: false, mensagem: process.env.VERCEL ? tr("Na Vercel não há programa rodando o tempo todo para buscar. Complete à mão.") : tr("Este negócio saiu da prospecção.") };
    atualizar(negocioId);
    return { ok: true };
  } catch (e) {
    return falha(e);
  }
}

/** O perfil que eu achei é mesmo dele? */
export async function confirmarPerfil(negocioId: string, perfil: string, eDele: boolean) {
  await exigirUsuario();
  await decidirPerfil(negocioId, perfil, eDele);
  atualizar(negocioId);
}

/** Lê prints e texto colado. Devolve sugestões para o formulário: quem grava é você, depois de conferir. */
export async function lerComIa(negocioId: string, f: FormData): Promise<NonNullable<Resultado>> {
  await exigirUsuario();
  const texto = String(f.get("texto") ?? "").trim();
  const prints = arquivos(f, "prints").slice(0, 3);
  if (!texto && !prints.length) return { ok: false, mensagem: tr("Cole um texto ou escolha um print.") };
  if (prints.some((a) => a.size > MAX_IMAGEM)) return { ok: false, mensagem: tr("Cada imagem pode ter até 5 MB.") };
  try {
    const imagens = (await Promise.all(prints.map(bytes))).map((b) => ({ mime: tipoDaImagem(b), base64: b.toString("base64") }));
    if (imagens.some((i) => !i.mime)) return { ok: false, mensagem: tr("Use imagens JPG, PNG ou WebP.") };
    const dados = await lerMaterialEnviado(negocioId, texto, imagens as { mime: string; base64: string }[]);
    return Object.keys(dados).length ? { ok: true, dados, mensagem: tr("Preenchi o que deu para ler. Confira antes de salvar.") } : { ok: false, mensagem: tr("Não deu para tirar nada daí.") };
  } catch (e) {
    return falha(e);
  }
}

/** Deixa um rascunho perguntando ao lead o que falta. */
export async function perguntarAoLead(negocioId: string, _: Resultado, __: FormData): Promise<Resultado> {
  const u = await exigirUsuario();
  const n = await db.negocio.findUnique({ where: { id: negocioId }, select: { pais: true, whatsapp: true, dossie: { select: { analise: true } } } });
  if (!n) return { ok: false, mensagem: tr("Negócio não encontrado.") };
  try {
    const texto = lerAnalise(n.dossie?.analise).pergunta || tradutor(idiomaDoCliente(n))("Me conta uma coisa: quais são os serviços que vocês mais fazem hoje?");
    await deixarRascunho(negocioId, texto, tr("Pergunta para completar o raio-x. Confira e envie."), { agente: "VOCE", agenteNome: u.nome });
    atualizar(negocioId);
    return { ok: true, ir: `/conversas?n=${negocioId}` };
  } catch (e) {
    return falha(e);
  }
}

// ------------------------------------------------------------------ propostas

export async function novaProposta(negocioId: string, _: Resultado, f: FormData): Promise<Resultado> {
  const u = await exigirUsuario();
  try {
    await criarProposta(negocioId, { produtoId: String(f.get("produtoId") ?? "") || null, problema: String(f.get("problema") ?? ""), solucao: String(f.get("solucao") ?? "") }, { agente: "VOCE", agenteNome: u.nome });
    revalidatePath(`/negocios/${negocioId}`);
    return { ok: true, mensagem: tr("Proposta pronta.") };
  } catch (e) {
    return falha(e);
  }
}

export async function propostaNaConversa(id: string, _: Resultado, __: FormData): Promise<Resultado> {
  const u = await exigirUsuario();
  try {
    const negocioId = await levarParaConversa(id, { agente: "VOCE", agenteNome: u.nome });
    atualizar(negocioId);
    return { ok: true, ir: `/conversas?n=${negocioId}` };
  } catch (e) {
    return falha(e);
  }
}

export async function descartarProposta(id: string) {
  await exigirUsuario();
  const p = await db.proposta.update({ where: { id }, data: { status: "DESCARTADA" }, select: { negocioId: true } });
  revalidatePath(`/negocios/${p.negocioId}`);
}
