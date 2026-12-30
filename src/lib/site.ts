import { tr } from "@/lib/i18n";
export type ClassificacaoSite =
  | { tipo: "nenhum"; url: null; rotulo: "sem site"; exibicao: null }
  | { tipo: "social"; url: string; rotulo: string; exibicao: string }
  | { tipo: "proprio"; url: string; rotulo: string; exibicao: string };

const REDES: Array<{ teste: RegExp; nome: string }> = [
  { teste: /(^|\.)instagram\.com$/i, nome: "Instagram" },
  { teste: /(^|\.)(wa\.me|whatsapp\.com)$/i, nome: "WhatsApp" },
  { teste: /(^|\.)(facebook\.com|fb\.com|fb\.me|m\.facebook\.com)$/i, get nome() { return tr("Facebook"); } },
  { teste: /(^|\.)linktr\.ee$/i, get nome() { return tr("Linktree"); } },
  { teste: /(^|\.)(bio\.link|beacons\.ai|carrd\.co|taplink\.cc|linkr\.bio|campsite\.bio|lnk\.bio|msha\.ke|allmylinks\.com|linksinsta\.me|linkbio\.co|linkme\.bio|instabio\.cc)$/i, get nome() { return tr("link na bio"); } },
  { teste: /(^|\.)(bit\.ly|tinyurl\.com|cutt\.ly|shorturl\.at|goo\.gl|t\.co)$/i, get nome() { return tr("link curto"); } },
  { teste: /(^|\.)tiktok\.com$/i, get nome() { return tr("TikTok"); } },
  { teste: /(^|\.)(youtube\.com|youtu\.be)$/i, nome: "YouTube" },
  { teste: /(^|\.)(ifood\.com\.br|anota\.ai|cardapio\.ai|goomer\.app|menudino\.com|ola\.click|pedir\.to)$/i, get nome() { return tr("cardápio"); } },
  { teste: /(^|\.)(booksy\.com|trinks\.com|fresha\.com|avec\.app|agenda\.app|calendly\.com|bestbarbers\.app|appbarber\.com\.br|greenbarber\.com\.br|simplesagenda\.com\.br)$/i, get nome() { return tr("agenda"); } },
  { teste: /(^|\.)(canva\.site|sites\.google\.com|business\.site|wixsite\.com|wordpress\.com|blogspot\.com)$/i, get nome() { return tr("página grátis"); } },
];

function normalizarUrl(bruto: string | null | undefined): URL | null {
  const limpo = (bruto ?? "").trim();
  if (!limpo) return null;
  const candidato = /^https?:\/\//i.test(limpo) ? limpo : /^[a-z0-9-]+(\.[a-z0-9-]+)+/i.test(limpo) ? `https://${limpo}` : null;
  if (!candidato) return null;
  try {
    const u = new URL(candidato);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    return u;
  } catch {
    return null;
  }
}

export function classificarSite(site: string | null | undefined): ClassificacaoSite {
  const u = normalizarUrl(site);
  if (!u) return { tipo: "nenhum", url: null, rotulo: "sem site", exibicao: null };

  const host = u.hostname.replace(/^www\./i, "");
  const caminho = u.pathname.replace(/\/+$/, "");
  const exibicao = caminho && caminho !== "/" ? `${host}${caminho}`.slice(0, 38) : host;

  const rede = REDES.find((r) => r.teste.test(host));
  if (rede) {
    return { tipo: "social", url: u.href, rotulo: tr("só {0}", rede.nome), exibicao };
  }
  return { tipo: "proprio", url: u.href, rotulo: host, exibicao };
}

export function temSiteProprio(site: string | null | undefined): boolean {
  return classificarSite(site).tipo === "proprio";
}

/** Caminhos do Instagram que não são perfil. */
const NAO_E_PERFIL = /^(p|reel|reels|tv|stories|explore|accounts|direct|share|s|about|legal|developer|popular)$/i;

/** "@perfil" a partir de um link, "@perfil" ou "perfil". Link de post, ou outra coisa: null. */
export function perfilInstagram(bruto: string | null | undefined): string | null {
  const limpo = (bruto ?? "").trim();
  const arroba = /^@?([a-z0-9._]{1,30})$/i.exec(limpo);
  // "loja.com" sem arroba é mais provável que seja um site.
  if (arroba && (limpo.startsWith("@") || !/\.(com|br|net|org)$/i.test(arroba[1]))) return `@${arroba[1].toLowerCase()}`;
  const u = normalizarUrl(limpo);
  if (!u || !/(^|\.)instagram\.com$/i.test(u.hostname)) return null;
  const nome = u.pathname.split("/")[1] ?? "";
  return /^[a-z0-9._]{1,30}$/i.test(nome) && !NAO_E_PERFIL.test(nome) ? `@${nome.toLowerCase()}` : null;
}

export const linkInstagram = (perfil: string | null | undefined) => {
  const p = perfilInstagram(perfil);
  return p ? `https://www.instagram.com/${p.slice(1)}/` : null;
};

/** O Maps às vezes traz o Instagram no lugar do site: cada um vai para o seu campo. */
export function separarInstagram(site: string | null | undefined, instagram: string | null | undefined): { site: string | null; instagram: string | null } {
  const dito = instagram?.trim() || null;
  const informado = perfilInstagram(dito) ?? dito;
  const social = classificarSite(site);
  const noSite = social.tipo === "social" ? perfilInstagram(social.url) : null;
  if (!noSite || (informado && informado !== noSite)) return { site: site?.trim() || null, instagram: informado };
  return { site: null, instagram: noSite };
}
