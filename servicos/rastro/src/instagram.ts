/**
 * Lê um perfil público do Instagram: o que qualquer pessoa vê abrindo o link sem entrar em conta nenhuma.
 *
 * Abre uma janela limpa (sem cookies, sem conta), carrega uma página só e fecha. Não disfarça o navegador, não troca
 * de endereço e não tenta passar por tela de login ou verificação: quando ela aparece, para e avisa quem chamou.
 */
import { chromium, type BrowserContext, type Page } from "playwright";

export type Foto = { base64: string; legenda: string };
export type Perfil = {
  perfil: string; nome: string | null; bio: string | null; /** Topo do perfil como aparece na tela: categoria, bio e link. */ texto: string;
  link: string | null; seguidores: string | null; privado: boolean; avatar: string | null; fotos: Foto[]; legendas: string[];
};

export class PerfilIndisponivel extends Error {
  constructor(public readonly motivo: "pediu_login" | "nao_existe" | "sem_dados") { super(motivo); this.name = "PerfilIndisponivel"; }
}

const NAO_EXISTE = /Esta página não está disponível|página não está disponível|Sorry, this page isn't available|Profile isn't available|Esta página no está disponible|Perfil não disponível/i;
const PRIVADO = /Esta conta é privada|This account is private|Esta cuenta es privada/i;
const VERIFICACAO = /confirm(e)? (you're|you are|que você) (human|não é um robô)|unusual (traffic|activity)|atividade incomum|suspicious|captcha/i;
const DA_REDE = /(^|\.)(cdninstagram\.com|fbcdn\.net)$/i;
const MAX_IMAGEM = 2_500_000;
const MAX_FOTOS = 6;

/** "123 seguidores, 4 seguindo… - Nome (@perfil) no Instagram: "bio"" → as partes. */
export function lerDescricao(d: string) {
  return {
    bio: d.match(/Instagram:\s*["“]([\s\S]+?)["”]?\s*$/i)?.[1]?.trim() || null,
    seguidores: d.match(/([\d.,]+\s?(?:mil|mi|[KMB])?)\s+(?:seguidores|followers)/i)?.[1]?.trim() || null,
  };
}

function linkDeFora(href: string): string | null {
  try {
    const u = new URL(href);
    const alvo = u.hostname === "l.instagram.com" ? u.searchParams.get("u") : u.href;
    if (!alvo) return null;
    const x = new URL(alvo);
    return /^https?:$/.test(x.protocol) && !/(^|\.)(instagram|facebook|threads|meta)\.(com|net)$/i.test(x.hostname) ? x.href.replace(/[?&]fbclid=[^&]*/, "") : null;
  } catch { return null; }
}

const meta = (page: Page, seletor: string) => page.locator(seletor).first().getAttribute("content", { timeout: 1_000 }).catch(() => null);

/** `preparar` existe para os testes responderem no lugar do Instagram. */
export async function lerPerfil(perfil: string, idioma: string, limiteMs: number, preparar?: (c: BrowserContext) => Promise<void>): Promise<Perfil> {
  const browser = await chromium.launch({ headless: process.env.GOOGLE_MAPS_HEADLESS === "1" || !!preparar });
  const prazo = setTimeout(() => void browser.close().catch(() => undefined), limiteMs);
  try {
    const contexto = await browser.newContext({ locale: idioma, viewport: { width: 1280, height: 1000 } });
    await preparar?.(contexto);
    const page = await contexto.newPage();
    // As imagens que a página já baixou servem: nada é pedido de novo.
    const imagens = new Map<string, Promise<Buffer | null>>();
    page.on("response", r => {
      if (r.request().resourceType() !== "image" || !r.ok()) return;
      try { if (DA_REDE.test(new URL(r.url()).hostname)) imagens.set(r.url(), r.body().catch(() => null)); } catch { /* endereço estranho: ignora */ }
    });

    const resposta = await page.goto(`https://www.instagram.com/${perfil}/`, { waitUntil: "domcontentloaded", timeout: 30_000 });
    if (resposta?.status() === 404) throw new PerfilIndisponivel("nao_existe");
    if (resposta && [401, 403, 429].includes(resposta.status())) throw new PerfilIndisponivel("pediu_login");
    await page.locator('header img, a[href*="/p/"] img, input[name="password"]').first().waitFor({ state: "attached", timeout: 12_000 }).catch(() => undefined);
    await page.waitForTimeout(1_500 + Math.random() * 2_000);

    if (/^\/(accounts|challenge)\//.test(new URL(page.url()).pathname)) throw new PerfilIndisponivel("pediu_login");
    const corpo = (await page.locator("body").innerText({ timeout: 5_000 }).catch(() => "")).slice(0, 20_000);
    const descricao = (await meta(page, 'meta[name="description"]')) || (await meta(page, 'meta[property="og:description"]')) || "";
    const texto = (await page.locator("header").first().innerText({ timeout: 1_000 }).catch(() => "")).trim().slice(0, 1_500);
    if (!descricao && !texto) {
      if (NAO_EXISTE.test(corpo)) throw new PerfilIndisponivel("nao_existe");
      if (VERIFICACAO.test(corpo) || await page.locator('input[name="password"]').count()) throw new PerfilIndisponivel("pediu_login");
      throw new PerfilIndisponivel("sem_dados");
    }

    const titulo = (await meta(page, 'meta[property="og:title"]')) || "";
    const posts = await page.locator('a[href*="/p/"] img, a[href*="/reel/"] img').evaluateAll(l => l.slice(0, 12).map(i => ({ src: (i as HTMLImageElement).currentSrc || (i as HTMLImageElement).src, legenda: (i as HTMLImageElement).alt || "" }))).catch(() => [] as { src: string; legenda: string }[]);
    const avatarUrl = (await page.locator("header img").first().getAttribute("src", { timeout: 1_000 }).catch(() => null)) || "";
    const links = await page.locator("header a[href]").evaluateAll(l => l.map(a => (a as HTMLAnchorElement).href)).catch(() => [] as string[]);
    const bytes = async (src: string) => {
      const b = await imagens.get(src);
      return b && b.length > 500 && b.length <= MAX_IMAGEM ? b.toString("base64") : null;
    };
    const fotos: Foto[] = [];
    for (const p of posts) {
      if (fotos.length >= MAX_FOTOS) break;
      const base64 = await bytes(p.src);
      if (base64) fotos.push({ base64, legenda: p.legenda.slice(0, 600) });
    }
    return {
      perfil, texto, ...lerDescricao(descricao),
      nome: titulo.match(/^(.+?)\s*\(@/)?.[1]?.trim() || null,
      link: links.map(linkDeFora).find(Boolean) ?? null,
      privado: PRIVADO.test(corpo),
      avatar: avatarUrl ? await bytes(avatarUrl) : null,
      fotos, legendas: posts.map(p => p.legenda.trim().slice(0, 600)).filter(Boolean),
    };
  } finally {
    clearTimeout(prazo);
    await browser.close().catch(() => undefined);
  }
}
