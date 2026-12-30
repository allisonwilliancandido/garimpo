import "server-only";

import { baixar } from "@/lib/dossie/rede";
import { viva } from "@/lib/dossie/imagem";
import { perfilInstagram } from "@/lib/site";

/** O que dá para saber lendo o site do lead como um visitante: texto, logo, cores e o link do Instagram. */
export type SiteLido = { url: string; titulo: string; descricao: string; texto: string; instagrams: string[]; logos: string[]; cores: string[] };

const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", aacute: "á", agrave: "à", acirc: "â", atilde: "ã", ccedil: "ç", eacute: "é", ecirc: "ê", iacute: "í", oacute: "ó", ocirc: "ô", otilde: "õ", uacute: "ú", uuml: "ü", ntilde: "ñ", ndash: "–", mdash: "—", hellip: "…", rsquo: "’", ldquo: "“", rdquo: "”" };
export const decodificar = (s: string) =>
  s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|\w{2,8});/gi, (tudo, k: string) => {
    if (k[0] !== "#") return ENT[k] ?? ENT[k.toLowerCase()] ?? tudo;
    const n = /^#x/i.test(k) ? parseInt(k.slice(2), 16) : Number(k.slice(1));
    return n > 31 && n < 0x110000 && !(n >= 0xd800 && n < 0xe000) ? String.fromCodePoint(n) : " ";
  });
const atributo = (tag: string, nome: string) => {
  const m = tag.match(new RegExp(`\\s${nome}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
  return m ? decodificar(m[1] ?? m[2] ?? m[3] ?? "").trim() : "";
};
const absoluto = (v: string, base: string) => {
  try {
    const u = new URL(v, base);
    return /^https?:$/.test(u.protocol) ? u.href : null;
  } catch {
    return null;
  }
};

export function textoDoHtml(html: string) {
  return decodificar(
    html
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<(script|style|svg|noscript|template|iframe|select)\b[\s\S]*?<\/\1\s*>/gi, " ")
      .replace(/<(br|\/p|\/div|\/li|\/h\d|\/section|\/tr|\/a|\/button)\b[^>]*>/gi, "\n")
      .replace(/<[^>]+>/g, " "),
  )
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter((l, i, todas) => l.length > 1 && todas.indexOf(l) === i)
    .join("\n");
}

/** Cores que vêm de fábrica em construtores de site: não dizem nada da marca. */
const DE_FABRICA = new Set("#0d6efd #007bff #0a58ca #6c757d #28a745 #198754 #dc3545 #ffc107 #17a2b8 #0dcaf0 #cf2e2e #ff6900 #fcb900 #7bdcb5 #00d084 #8ed1fc #0693e3 #abb8c3 #eb144c #f78da7 #9b51e0 #0000ee #551a8b #25d366 #128c7e #1877f2 #e4405f #ff0000 #0000ff #00ff00 #0073aa #007cba".split(" "));

/** As cores que mais aparecem no CSS, com peso maior para as que o próprio site chama de principal. */
export function coresDoCss(css: string, tema = ""): string[] {
  const pontos = new Map<string, number>();
  const somar = (bruto: string, peso: number) => {
    const c = bruto.toLowerCase();
    const h = c.length === 4 ? `#${c[1]}${c[1]}${c[2]}${c[2]}${c[3]}${c[3]}` : c;
    if (!/^#[0-9a-f]{6}$/.test(h) || DE_FABRICA.has(h) || !viva(...([1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number]))) return;
    pontos.set(h, (pontos.get(h) ?? 0) + peso);
  };
  const proprio = css.replace(/--(?:wp--preset|bs|swiper|fa|elementor-?kit)[\w-]*\s*:[^;}]*/gi, "");
  if (tema) somar(tema, 12);
  for (const m of proprio.matchAll(/--[\w-]*(?:primary|brand|accent|principal|main|cor)[\w-]*\s*:\s*(#[0-9a-f]{6}|#[0-9a-f]{3})\b/gi)) somar(m[1], 10);
  for (const m of proprio.matchAll(/#(?:[0-9a-f]{6}|[0-9a-f]{3})\b/gi)) somar(m[0], 1);
  // Uma cor vista uma ou duas vezes pode ser de um botão qualquer.
  return [...pontos].filter(([, n]) => n >= 4).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([c]) => c);
}

export function lerHtml(html: string, url: string): SiteLido & { folhas: string[]; internos: string[] } {
  const tags = (nome: string) => [...html.matchAll(new RegExp(`<${nome}\\b[^>]*>`, "gi"))].map((m) => m[0]);
  const metas = tags("meta");
  const meta = (n: string) => atributo(metas.find((t) => [atributo(t, "name"), atributo(t, "property")].some((x) => x.toLowerCase() === n)) ?? "", "content");
  const links = tags("link");
  const ancoras = [...html.matchAll(/<a\b[^>]*>/gi)].map((m) => absoluto(atributo(m[0], "href"), url)).filter((x): x is string => !!x);
  const logos: (string | null)[] = [];
  for (const m of html.matchAll(/"logo"\s*:\s*(?:"([^"]+)"|\{[^{}]*?"(?:url|contentUrl)"\s*:\s*"([^"]+)")/g)) logos.push(absoluto((m[1] ?? m[2]).replace(/\\\//g, "/"), url));
  for (const t of tags("img")) if (/\blogo|logo\b|logotipo|marca/i.test([atributo(t, "class"), atributo(t, "id"), atributo(t, "alt"), atributo(t, "src")].join(" "))) logos.push(absoluto(atributo(t, "src") || atributo(t, "data-src"), url));
  for (const t of links) if (/apple-touch-icon/i.test(atributo(t, "rel"))) logos.push(absoluto(atributo(t, "href"), url));
  const casa = new URL(url).hostname;
  return {
    url,
    titulo: decodificar(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "").replace(/\s+/g, " ").trim().slice(0, 200),
    descricao: (meta("description") || meta("og:description")).replace(/\s+/g, " ").slice(0, 600),
    texto: textoDoHtml(html.replace(/<head\b[\s\S]*?<\/head>/i, " ")).slice(0, 8000),
    instagrams: [...new Set(ancoras.map((a) => (/instagram\.com/i.test(a) ? perfilInstagram(a) : null)).filter((x): x is string => !!x))],
    logos: [...new Set(logos.filter((x): x is string => !!x && !/\.svg(\?|$)/i.test(x)))].slice(0, 3),
    cores: coresDoCss([...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]).join("\n") + [...html.matchAll(/\sstyle="([^"]*)"/gi)].map((m) => m[1]).join(";"), meta("theme-color")),
    folhas: links.filter((t) => /stylesheet/i.test(atributo(t, "rel"))).map((t) => absoluto(atributo(t, "href"), url)).filter((x): x is string => !!x && !/fonts\.googleapis|bootstrap|font-?awesome|swiper|wp-includes/i.test(x)).slice(0, 3),
    internos: [...new Set(ancoras.filter((a) => new URL(a).hostname === casa && /sobre|quem-somos|servic|serviç|produto|tratamento|about|services|nosotros|servicios/i.test(new URL(a).pathname)).map((a) => a.split("#")[0]))].filter((a) => a !== url).slice(0, 2),
  };
}

/** Em charset antigo, "ç" viraria lixo. */
const emTexto = (b: { dados: Buffer; tipo: string }) => new TextDecoder(/iso-8859-1|windows-1252/i.test(b.tipo + b.dados.subarray(0, 1500).toString("latin1").replace(/[\s\S]*?charset/i, "charset").slice(0, 40)) ? "windows-1252" : "utf-8").decode(b.dados);

export async function lerSite(endereco: string): Promise<SiteLido> {
  const p = await baixar(endereco);
  if (!/html/.test(p.tipo)) throw new Error("não é uma página");
  const html = emTexto(p);
  const r = lerHtml(html, p.url);
  const extra = async (u: string) => baixar(u, { max: 800_000, prazoMs: 10_000 }).then(emTexto, () => "");
  const [css, paginas] = await Promise.all([Promise.all(r.folhas.map(extra)), Promise.all(r.internos.map(extra))]);
  const vistas = new Set(r.texto.split("\n"));
  const mais = paginas.flatMap((h) => textoDoHtml(h.replace(/<head\b[\s\S]*?<\/head>/i, " ")).split("\n")).filter((l) => !vistas.has(l) && vistas.add(l));
  const doCss = css.some(Boolean) ? coresDoCss(css.join("\n")) : [];
  return { url: r.url, titulo: r.titulo, descricao: r.descricao, texto: `${r.texto}\n${mais.join("\n")}`.trim().slice(0, 12_000), instagrams: r.instagrams, logos: r.logos, cores: [...new Set([...r.cores, ...doCss])].slice(0, 2) };
}
