import { tr } from "@/lib/i18n";

/**
 * O que o raio-x guarda de cada negócio. Sem "server-only": a tela usa as mesmas regras.
 * O que ninguém informou fica faltando: nada aqui é inventado.
 */
export const CAMPOS = [
  { id: "sobre", essencial: true, linhas: 3, get nome() { return tr("O que o negócio faz"); }, get dica() { return tr("Em uma ou duas frases. Aparece na página do cliente."); } },
  { id: "servicos", essencial: true, linhas: 4, get nome() { return tr("Serviços ou produtos"); }, get dica() { return tr("Um por linha. Dá para explicar depois de dois-pontos."); } },
  { id: "cores", essencial: false, linhas: 0, get nome() { return tr("Cores da marca"); }, get dica() { return tr("Até 4. A primeira é a principal."); } },
  { id: "publico", essencial: false, linhas: 2, get nome() { return tr("Quem compra dele"); }, get dica() { return tr("Ex.: famílias do bairro, noivas, empresas."); } },
  { id: "diferenciais", essencial: false, linhas: 3, get nome() { return tr("O que ele tem de diferente"); }, get dica() { return tr("Só o que você viu. Ex.: atende domingo, 20 anos no bairro."); } },
  { id: "tom", essencial: false, linhas: 2, get nome() { return tr("Jeito de falar"); }, get dica() { return tr("Ex.: brincalhão, formal, técnico."); } },
] as const;
export type CampoId = (typeof CAMPOS)[number]["id"];
export const IDS_CAMPOS = CAMPOS.map((c) => c.id) as CampoId[];

/** De onde veio cada informação. O que você informou nunca é trocado por máquina. */
export type Origem = "encontrado" | "ia" | "voce";
export type Informacao = { valor: string; origem: Origem; em: string };
export type Campos = Partial<Record<CampoId, Informacao>>;
export type Estado = "PRECISA" | "PARCIAL" | "COMPLETO";

/** Em que pé está a busca automática deste raio-x. */
export type Fase = "PARADA" | "FILA" | "LENDO" | "ANALISANDO" | "PRONTA" | "FALHOU";
/** O sistema ainda está trabalhando: não é hora de pedir nada para você, nem de montar a página. */
export const EM_ANDAMENTO: Fase[] = ["FILA", "LENDO", "ANALISANDO"];
export const emAndamento = (fase: string | null | undefined) => EM_ANDAMENTO.includes(fase as Fase);

export type PerfilLido = { perfil: string; nome: string | null; bio: string | null; texto: string; link: string | null; seguidores: string | null; privado: boolean; legendas: string[]; /** Por que é dele. */ porque: string; em: string };
export type Candidato = { perfil: string; porque: string };
/** O que foi lido na internet, como estava lá. */
export type Fontes = { instagram?: PerfilLido; site?: { url: string; titulo: string; descricao: string; texto: string; instagrams: string[]; em: string }; candidatos?: Candidato[]; /** Perfil já escolhido, esperando a vez de ser lido: não paga outra busca. */ alvo?: { perfil: string; motivo: string; em: string }; /** Perfis que você disse que não são dele. */ recusados?: string[] };

export type FonteTrecho = "instagram" | "site" | "maps" | "voce";
export type Prova = { fonte: FonteTrecho; trecho: string };
export type Analise = {
  /** Muda quando muda o que foi lido: igual, não paga outra análise. */
  assinatura?: string;
  provas?: Partial<Record<CampoId, Prova[]>>;
  oportunidade?: { problema: string; solucao: string; produtoId: string | null; prova: Prova } | null;
  pagina?: { chamada: string; sobre: string; servicos: [string, string][] };
  pergunta?: string;
  /** Quantas conclusões caíram por não terem prova no material. */
  semProva?: number;
};

const lerObjeto = <T extends object>(json: string | null | undefined): T => {
  try {
    const x = JSON.parse(json || "{}");
    return x && typeof x === "object" && !Array.isArray(x) ? (x as T) : ({} as T);
  } catch {
    return {} as T;
  }
};
export const lerFontes = (json: string | null | undefined) => lerObjeto<Fontes>(json);
export const lerAnalise = (json: string | null | undefined) => lerObjeto<Analise>(json);

export const MAX_CAMPO = 2000;
export const MAX_FOTOS = 6;

export function lerCampos(json: string | null | undefined): Campos {
  try {
    const x = JSON.parse(json || "{}") as Record<string, Partial<Informacao>>;
    return Object.fromEntries(IDS_CAMPOS.filter((id) => typeof x?.[id]?.valor === "string" && x[id].valor).map((id) => [id, x[id]])) as Campos;
  } catch {
    return {};
  }
}

export function lerFotos(json: string | null | undefined): string[] {
  try {
    const x = JSON.parse(json || "[]");
    return Array.isArray(x) ? x.filter((f): f is string => typeof f === "string") : [];
  } catch {
    return [];
  }
}

export const lerCores = (v: string | null | undefined) => [...new Set((v ?? "").match(/#[0-9a-f]{6}\b/gi)?.map((c) => c.toLowerCase()) ?? [])].slice(0, 4);

export const limparCampo = (id: CampoId, v: string) => (id === "cores" ? lerCores(v).join(",") : v.replace(/\r\n/g, "\n").trim().slice(0, MAX_CAMPO));

/** O que falta para o raio-x servir. A marca vale pelas cores ou pelo logo: um dos dois já dá uma página com a cara dele. */
export function avaliar(campos: Campos, logo: string | null | undefined): { estado: Estado; essenciais: string[]; outros: string[] } {
  const essenciais: string[] = CAMPOS.filter((c) => c.essencial && !campos[c.id]).map((c) => c.nome);
  if (!campos.cores && !logo) essenciais.push(tr("Logo ou cores da marca"));
  const outros = CAMPOS.filter((c) => !c.essencial && c.id !== "cores" && !campos[c.id]).map((c) => c.nome);
  return { estado: essenciais.length ? "PRECISA" : outros.length ? "PARCIAL" : "COMPLETO", essenciais, outros };
}

export const NOME_ORIGEM: Record<Origem, string> = {
  get encontrado() { return tr("encontrado"); },
  get ia() { return tr("deduzido pela IA"); },
  get voce() { return tr("informado por você"); },
};

export const NOME_FONTE: Record<FonteTrecho, string> = {
  instagram: "Instagram",
  maps: "Google Maps",
  get site() { return tr("site dele"); },
  get voce() { return tr("informado por você"); },
};
