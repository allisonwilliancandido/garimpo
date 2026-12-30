import type { Candidato } from "@/lib/dossie/campos";
import { perfilInstagram } from "@/lib/site";

/** Este perfil é mesmo deste negócio? Contas puras, sem IA: na dúvida quem decide é você. */
export type Quem = { nome: string; cidade: string | null; telefone: string | null; whatsapp: string | null; site: string | null };
type Visto = { perfil: string; nome?: string | null; texto: string; link?: string | null };

export const simples = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
/** Dizem o ramo, não quem é: "Barbearia do João" e "Barbearia Central" não são o mesmo por isto. */
const GENERICAS = new Set("loja lojas clinica consultorio salao studio estudio barbearia barber shop restaurante pizzaria lanchonete padaria confeitaria cafe bar pet petshop oficina mecanica auto academia escola curso farmacia mercado dentista odontologia odonto advocacia advogados dr dra beleza estetica hair casa centro espaco the and with para das dos com ltda me eireli del los las".split(" "));

export function nomeParecido(nome: string, onde: string): boolean {
  const palavras = simples(nome).split(" ").filter((p) => p.length > 2);
  const proprias = palavras.filter((p) => !GENERICAS.has(p));
  const usar = proprias.length ? proprias : palavras;
  if (!usar.length) return false;
  const junto = simples(onde).replace(/ /g, "");
  const tem = (l: string[]) => l.filter((p) => junto.includes(p)).join("").length / l.join("").length;
  // Nome só de palavras genéricas ("Clínica Odonto Centro") precisa bater inteiro.
  return tem(usar) >= (proprias.length ? 0.6 : 1);
}

const hostDe = (u: string | null | undefined) => {
  try {
    return new URL(/^https?:/i.test(u ?? "") ? u! : `https://${u}`).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
};

export type Sinais = { nome: boolean; cidade: boolean; telefone: boolean; site: boolean };
export function sinaisDe(n: Quem, v: Visto): Sinais {
  const texto = `${v.texto} ${v.link ?? ""}`;
  const numeros = texto.replace(/(?<=\d)[\s().-]+(?=\d)/g, "").match(/\d{8,}/g) ?? [];
  const finais = [n.telefone, n.whatsapp].map((t) => (t ?? "").replace(/\D/g, "").slice(-8)).filter((t) => t.length === 8);
  const cidade = simples((n.cidade ?? "").split(",")[0]);
  const casa = hostDe(n.site);
  return {
    nome: nomeParecido(n.nome, `${v.perfil} ${v.nome ?? ""}`),
    cidade: cidade.length > 2 && ` ${simples(texto)} `.includes(` ${cidade} `),
    telefone: finais.some((f) => numeros.some((x) => x.endsWith(f))),
    site: !!casa && !!v.link && hostDe(v.link) === casa,
  };
}

/** Certeza: telefone ou site batem, ou nome e cidade juntos. Só o nome igual não basta. */
export const certeza = (s: Sinais) => s.telefone || s.site || (s.nome && s.cidade);

const NOME_SINAL: Record<keyof Sinais, string> = { telefone: "mesmo telefone", site: "mesmo site", nome: "nome parecido", cidade: "mesma cidade" };
/** Chaves de tradução: a tela passa cada uma por tr(). */
export const porQue = (s: Sinais) => (["telefone", "site", "nome", "cidade"] as const).filter((k) => s[k]).map((k) => NOME_SINAL[k]).join(", ");

/** Resultados de uma busca comum → perfis do Instagram, do mais provável para o menos. */
export function candidatosDaBusca(n: Quem, achados: { titulo: string; link: string; trecho: string }[]): (Candidato & { certo: boolean })[] {
  const vistos = new Map<string, Candidato & { certo: boolean; pontos: number }>();
  for (const a of achados) {
    const perfil = /instagram\.com/i.test(a.link) ? perfilInstagram(a.link) : null;
    if (!perfil || vistos.has(perfil)) continue;
    const s = sinaisDe(n, { perfil, nome: a.titulo, texto: `${a.titulo} ${a.trecho}` });
    const pontos = (s.telefone ? 4 : 0) + (s.nome ? 2 : 0) + (s.cidade ? 1 : 0);
    if (s.nome || s.telefone) vistos.set(perfil, { perfil, porque: porQue(s), certo: certeza(s), pontos });
  }
  return [...vistos.values()].sort((a, b) => b.pontos - a.pontos).slice(0, 3).map(({ perfil, porque, certo }) => ({ perfil, porque, certo }));
}
