import { tr } from "@/lib/i18n";
import "server-only";

import { idiomaDoCliente, paisDoCliente } from "@/lib/cliente-pais";
import { db } from "@/lib/db";
import { gravarDossie, tipoDaImagem } from "@/lib/dossie";
import { emAndamento, lerCampos, lerFontes, lerFotos, MAX_FOTOS, type Campos, type CampoId, type Fontes } from "@/lib/dossie/campos";
import { candidatosDaBusca, certeza, porQue, sinaisDe } from "@/lib/dossie/identidade";
import { lerImagem } from "@/lib/dossie/imagem";
import { baixar } from "@/lib/dossie/rede";
import { lerSite } from "@/lib/dossie/site-lead";
import { iaLigada } from "@/lib/ia/modelo";
import { buscarNaWeb, lerPerfilPublico, RastroErro, type PerfilDoRastro } from "@/lib/rastro";
import { inicioDoDia } from "@/lib/regras";
import { classificarSite, perfilInstagram } from "@/lib/site";
import { lerTravas } from "@/lib/travas";

/**
 * Descobre o que dá sobre o negócio: site, Instagram, logo e cores. Só páginas públicas, um perfil por vez e com
 * limite por dia. O que não der para ler ou confirmar fica faltando e aparece em Hoje para você completar.
 */

const FORA = ["FECHADO", "DESCARTADO"];
const DIA = 86_400_000;
/** Amanhã de manhã, espalhado: a fila não acorda inteira no mesmo minuto. */
export const amanha = () => new Date(inicioDoDia().getTime() + DIA + 8 * 3_600_000 + Math.random() * 2 * 3_600_000);

const recente = (em: string) => Date.now() - Date.parse(em) < DIA;
const PRIVADO = () => tr("O Instagram dele é privado: só deu para ler o topo do perfil.");

/** Põe na fila. Sozinho (`auto`) respeita a trava "Só quando eu pedir" e não repete o que já foi buscado. */
export async function pedirColeta(negocioId: string, { auto = false } = {}): Promise<boolean> {
  // Na Vercel não há processo fixo para tocar a fila: ficaria esperando para sempre.
  if (process.env.VERCEL) return false;
  if (auto && (await lerTravas()).raioxManual.ligado) return false;
  const n = await db.negocio.findUnique({ where: { id: negocioId }, select: { etapa: true, dossie: { select: { fase: true } } } });
  if (!n || FORA.includes(n.etapa) || (auto && n.dossie && n.dossie.fase !== "PARADA")) return false;
  if (await db.tarefa.count({ where: { negocioId, tipo: { in: ["RAIOX_COLETA", "RAIOX_ANALISE"] }, status: { in: ["PENDENTE", "RODANDO"] } } })) {
    // Já está na fila esperando o dia virar: pedir de novo não fura o limite.
    return emAndamento(n.dossie?.fase);
  }
  await db.dossie.upsert({ where: { negocioId }, update: { fase: "FILA", aviso: null }, create: { negocioId, fase: "FILA" } });
  await db.tarefa.create({ data: { tipo: "RAIOX_COLETA", negocioId, rodarEm: new Date() } });
  return true;
}

/** Lê o que falta. Devolve uma data quando precisa continuar depois (ritmo ou limite do dia). */
export async function coletar(negocioId: string): Promise<Date | void> {
  const n = await db.negocio.findUnique({ where: { id: negocioId }, include: { dossie: true } });
  if (!n?.dossie) return;
  const anotar = (dados: { fase?: string; aviso?: string | null; fontes?: string; perfilEm?: Date }) => db.dossie.update({ where: { negocioId }, data: dados });
  if (FORA.includes(n.etapa)) return void (await anotar({ fase: "PARADA", aviso: null }));
  await anotar({ fase: "LENDO", aviso: null });

  const fontes = lerFontes(n.dossie.fontes);
  const guardar = () => anotar({ fontes: JSON.stringify(fontes) });
  const avisos: string[] = [];

  // 1. O site dele. Lido há pouco (a fila voltou por causa do ritmo do Instagram): não abre de novo.
  const site = classificarSite(n.site);
  const linkNaBio = site.tipo === "social" && !/instagram\.com|facebook\.com|fb\.|wa\.me|whatsapp\.com|tiktok|youtu|bit\.ly|goo\.gl/i.test(site.url);
  if ((site.tipo === "proprio" || linkNaBio) && !(fontes.site && recente(fontes.site.em))) {
    try {
      const s = await lerSite(site.url);
      fontes.site = { url: s.url, titulo: s.titulo, descricao: s.descricao, texto: s.texto, instagrams: s.instagrams, em: new Date().toISOString() };
      await guardar();
      if (site.tipo === "proprio") await marcaDoSite(negocioId, s.logos, s.cores);
    } catch (e) {
      console.error("[raio-x] site:", e instanceof Error ? e.message : e);
      avisos.push(tr("Não consegui ler o site."));
    }
  }

  // 2. Qual é o Instagram.
  const recusados = new Set(fontes.recusados ?? []);
  const informado = perfilInstagram(n.instagram);
  let alvo = informado;
  let motivo = informado ? "informado na ficha" : "";
  if (!alvo && fontes.alvo && recente(fontes.alvo.em) && !recusados.has(fontes.alvo.perfil)) ({ perfil: alvo, motivo } = fontes.alvo);
  if (!alvo) {
    fontes.candidatos = [];
    const doSite = (fontes.site?.instagrams ?? []).filter((p) => !recusados.has(p));
    if (doSite.length === 1) [alvo, motivo] = [doSite[0], "link no site dele"];
    else if (doSite.length) fontes.candidatos = doSite.slice(0, 3).map((perfil) => ({ perfil, porque: "link no site dele" }));
    else {
      try {
        const achados = await buscarNaWeb(`${n.nome} ${(n.cidade ?? "").split(",")[0]} instagram`, paisDoCliente(n));
        const lista = candidatosDaBusca(n, achados ?? []).filter((c) => !recusados.has(c.perfil));
        // Dois "certos" já não é certeza.
        const certos = lista.filter((c) => c.certo);
        if (certos.length === 1) [alvo, motivo] = [certos[0].perfil, certos[0].porque];
        else fontes.candidatos = lista.map(({ perfil, porque }) => ({ perfil, porque }));
      } catch (e) {
        avisos.push(e instanceof Error ? e.message : String(e));
      }
    }
    fontes.alvo = alvo ? { perfil: alvo, motivo, em: new Date().toISOString() } : undefined;
    await guardar();
  }

  // 3. O perfil. Lido há pouco: vale o que já está guardado.
  if (alvo && fontes.instagram?.perfil === alvo && recente(fontes.instagram.em)) {
    if (fontes.instagram.privado) avisos.push(PRIVADO());
  } else if (alvo) {
    const limite = (await lerTravas()).perfisPorDia;
    if (limite.ligado && (await db.dossie.count({ where: { perfilEm: { gte: inicioDoDia() } } })) >= limite.valor) {
      await anotar({ fase: "FILA", aviso: tr("Limite de perfis de hoje atingido. Continua amanhã.") });
      return amanha();
    }
    try {
      const p = await lerPerfilPublico(alvo, idiomaDoCliente(n));
      if (!p) avisos.push(tr("Ligue o Rastro em Conexões para ler o Instagram."));
      else {
        await anotar({ perfilEm: new Date() });
        const sinais = sinaisDe(n, { perfil: p.perfil, nome: p.nome, texto: `${p.texto} ${p.bio ?? ""}`, link: p.link });
        // Você informou, ou o perfil lido confirma. Link no site do lead pode ser o da agência que fez o site.
        if (informado || certeza(sinais) || (motivo === "link no site dele" && sinais.nome)) {
          fontes.instagram = { perfil: alvo, nome: p.nome, bio: p.bio, texto: p.texto, link: p.link, seguidores: p.seguidores, privado: p.privado, legendas: p.legendas.map(semMaquina).filter(Boolean), porque: [motivo, porQue(sinais)].filter(Boolean).join(", "), em: new Date().toISOString() };
          fontes.candidatos = [];
          await guardar();
          if (!informado) await db.negocio.update({ where: { id: negocioId }, data: { instagram: alvo } });
          if (p.privado) avisos.push(PRIVADO());
          await marcaDoPerfil(negocioId, p);
        } else {
          fontes.candidatos = [{ perfil: alvo, porque: motivo }];
          await guardar();
        }
      }
    } catch (e) {
      if (e instanceof RastroErro && e.tenteEmSegundos && e.motivo !== "instagram_parado") {
        const depois = new Date(Date.now() + (e.tenteEmSegundos + 5) * 1000);
        await anotar({ fase: "FILA", aviso: depois.getTime() - Date.now() > 10 * 60_000 ? tr("Esperando a vez de ler o Instagram, para não forçar o ritmo.") : null });
        return depois;
      }
      avisos.push(e instanceof Error ? e.message : String(e));
    }
  } else if (fontes.candidatos?.length) avisos.push(tr("Achei perfis parecidos no Instagram. Confirme qual é o dele."));
  else avisos.push(tr("Não achei o Instagram dele."));

  // 4. O que ele mesmo diz já serve, sem gastar IA.
  const dito = fontes.instagram?.bio || fontes.site?.descricao || "";
  if (dito.length >= 20) await gravarSeVazio(negocioId, { sobre: dito });

  const aviso = avisos.join(" ") || null;
  if (await iaLigada()) {
    await anotar({ fase: "ANALISANDO", aviso });
    await db.tarefa.create({ data: { tipo: "RAIOX_ANALISE", negocioId, rodarEm: new Date() } });
  } else await anotar({ fase: "PRONTA", aviso });
}

/** Descrição que o próprio Instagram gera para leitor de tela: não é fala do negócio. */
const semMaquina = (l: string) =>
  l
    .replace(/^(?:photo|video|foto|vídeo)\b.{0,120}?\b(?:on|em|el)\s[^.]{4,40}\.\s*/i, "")
    .replace(/(?:may be an? |pode ser uma? |puede ser una? )[\s\S]*$/i, "")
    .trim();

/** Busca não troca nada que já exista: nem o que você informou, nem o que outra leitura achou antes. */
async function gravarSeVazio(negocioId: string, campos: Partial<Record<CampoId, string>>) {
  const ja: Campos = lerCampos((await db.dossie.findUnique({ where: { negocioId }, select: { campos: true } }))?.campos);
  await gravarDossie(negocioId, { origem: "encontrado", campos: Object.fromEntries(Object.entries(campos).filter(([k]) => !ja[k as CampoId])) });
}

async function marcaDoSite(negocioId: string, logos: string[], coresDoSite: string[]) {
  const d = await db.dossie.findUniqueOrThrow({ where: { negocioId }, select: { logo: true } });
  let cores = coresDoSite;
  if (!d.logo) {
    for (const url of logos) {
      const b = await baixar(url, { max: 3_000_000, prazoMs: 10_000 }).then((r) => r.dados, () => null);
      const img = b && tipoDaImagem(b) ? await lerImagem(b, 800, "png") : null;
      if (!img || img.menorLado < 40) continue;
      await gravarDossie(negocioId, { origem: "encontrado", logo: img.dados });
      // A cor do logo é a da marca; a do CSS pode ser do tema.
      cores = [...new Set([...img.cores, ...coresDoSite])].slice(0, 2);
      break;
    }
  }
  if (cores.length) await gravarSeVazio(negocioId, { cores: cores.join(",") });
}

async function marcaDoPerfil(negocioId: string, p: PerfilDoRastro) {
  const d = await db.dossie.findUniqueOrThrow({ where: { negocioId }, select: { logo: true, fotos: true, perfilEm: true, analisadoEm: true } });
  const avatar = p.avatar ? Buffer.from(p.avatar, "base64") : null;
  const img = avatar && tipoDaImagem(avatar) ? await lerImagem(avatar, 800, "png") : null;
  // Foto de pessoa no perfil não é logo: vale só quando é desenho de poucas cores.
  if (img?.pareceLogo) {
    if (!d.logo) await gravarDossie(negocioId, { origem: "encontrado", logo: img.dados });
    if (img.cores.length) await gravarSeVazio(negocioId, { cores: img.cores.join(",") });
  }
  // Com alguma foto lá, você já escolheu (ou tirou) o que quis.
  if (lerFotos(d.fotos).length || d.analisadoEm) return;
  const fotos: Buffer[] = [];
  for (const f of p.fotos.slice(0, MAX_FOTOS)) {
    const b = Buffer.from(f.base64, "base64");
    const lida = tipoDaImagem(b) ? await lerImagem(b, 1400, "jpeg") : null;
    if (lida && lida.menorLado >= 240) fotos.push(lida.dados);
  }
  if (fotos.length) await gravarDossie(negocioId, { origem: "encontrado", fotosNovas: fotos });
}

/** Você disse qual é (ou que nenhum é) o Instagram dele. */
export async function decidirPerfil(negocioId: string, perfil: string, eDele: boolean) {
  const d = await db.dossie.findUnique({ where: { negocioId }, select: { fontes: true } });
  const fontes: Fontes = lerFontes(d?.fontes);
  if (!d || !fontes.candidatos?.some((c) => c.perfil === perfil)) return;
  fontes.candidatos = eDele ? [] : fontes.candidatos.filter((c) => c.perfil !== perfil);
  if (!eDele) fontes.recusados = [...new Set([...(fontes.recusados ?? []), perfil])].slice(-20);
  await db.dossie.update({ where: { negocioId }, data: { fontes: JSON.stringify(fontes) } });
  if (eDele) {
    await db.negocio.update({ where: { id: negocioId }, data: { instagram: perfil } });
    await pedirColeta(negocioId);
  }
}
