/**
 * Tabela de planos do CRM Fabra. Sem "server-only": a tela também lê.
 *
 * Valores em centavos. O preço é por moeda (US$ não é conversão de R$; hoje
 * têm o mesmo número, mas cada um é editado à parte). A implantação é uma
 * linha separada e opcional: o cliente pode configurar sozinho.
 *
 * Para mudar preço, edite aqui.
 */

export type Moeda = "BRL" | "USD";
export const MOEDAS: Moeda[] = ["BRL", "USD"];
export const NOME_MOEDA: Record<Moeda, string> = { BRL: "R$ (Brasil)", USD: "US$ (exterior)" };
export const ehMoeda = (v: unknown): v is Moeda => v === "BRL" || v === "USD";

/** AVULSA: uma cobrança. RECORRENTE: assinatura mensal. PARCELADA: cartão em N vezes. */
export type TipoCobranca = "AVULSA" | "RECORRENTE" | "PARCELADA";

export type PrecoPlano = {
  /** Centavos cobrados por este item (total, não a parcela). */
  total: number;
  tipo: TipoCobranca;
  parcelas?: number;
  /** Para recorrente: o valor de cada mês. */
  mensalidade?: number;
  meses?: number;
  bonusMeses: number;
  pagamento: ("pix" | "cartao" | "cartao_internacional")[];
  /** Frase que o vendedor (e a IA) pode usar. */
  texto: string;
};

export type Plano = {
  id: "mensal" | "semestral_parcelado" | "semestral_a_vista";
  nome: string;
  fidelidade: boolean;
  /** null = não existe nesta moeda. */
  preco: Record<Moeda, PrecoPlano | null>;
};

export const IMPLANTACAO: { valor: Record<Moeda, number>; escopoHoras: number | null } = {
  valor: { BRL: 140000, USD: 140000 },
  /** A implantação cobre até 4 horas de configuração. */
  escopoHoras: 4,
};

export const PLANOS: Plano[] = [
  {
    id: "mensal",
    nome: "Mensal",
    fidelidade: false,
    preco: {
      BRL: { total: 36000, tipo: "RECORRENTE", mensalidade: 36000, bonusMeses: 0, pagamento: ["pix", "cartao"], texto: "R$ 360,00 por mês, sem fidelidade." },
      USD: { total: 36000, tipo: "RECORRENTE", mensalidade: 36000, bonusMeses: 0, pagamento: ["cartao_internacional"], texto: "US$ 360.00 per month, no lock-in." },
    },
  },
  {
    id: "semestral_parcelado",
    nome: "Semestral parcelado",
    fidelidade: false,
    preco: {
      BRL: { total: 195000, tipo: "PARCELADA", parcelas: 6, meses: 6, bonusMeses: 0, pagamento: ["cartao"], texto: "6x de R$ 325,00 no cartão (R$ 1.950,00). Os juros do cartão ficam por conta do contratante." },
      USD: null,
    },
  },
  {
    id: "semestral_a_vista",
    nome: "Semestral à vista",
    fidelidade: false,
    preco: {
      BRL: { total: 192000, tipo: "AVULSA", meses: 6, bonusMeses: 6, pagamento: ["pix"], texto: "R$ 1.920,00 no Pix. Pagando à vista no Pix, os 6 meses seguintes não são cobrados: 12 meses de uso, R$ 160,00 por mês." },
      USD: { total: 192000, tipo: "AVULSA", meses: 6, bonusMeses: 6, pagamento: ["cartao_internacional"], texto: "US$ 1,920.00 paid upfront. Paying upfront, the following 6 months are not charged: 12 months of use, US$ 160.00 per month." },
    },
  },
];

export const planoPorId = (id: string) => PLANOS.find((p) => p.id === id) ?? null;

/** "R$ 1.400,00" / "US$ 1,400.00". */
export function dinheiro(centavos: number | null | undefined, moeda: string = "BRL") {
  const usd = moeda === "USD";
  const n = ((centavos ?? 0) / 100).toLocaleString(usd ? "en-US" : "pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${usd ? "US$" : "R$"} ${n}`;
}

export type ItemCobranca = {
  titulo: string;
  valor: number;
  moeda: Moeda;
  tipo: TipoCobranca;
  parcelas?: number;
  descricao: string;
  planoId: string;
};

/**
 * O que cobrar para fechar um plano. Devolve 1 item (o plano) e, se pedido,
 * um 2º (a implantação, à parte, à vista). Falha se a combinação não existe.
 */
export function itensDoPlano(planoId: string, moeda: Moeda, comImplantacao: boolean): ItemCobranca[] {
  const plano = planoPorId(planoId);
  if (!plano) throw new Error("Plano desconhecido.");
  const p = plano.preco[moeda];
  if (!p) throw new Error(`O plano ${plano.nome} não existe em ${moeda === "USD" ? "US$" : "R$"}.`);
  // Travas de coerência: bônus só no semestral à vista; parcelamento só em R$.
  if (p.bonusMeses && plano.id !== "semestral_a_vista") throw new Error("Bônus de meses só vale no semestral à vista.");
  if (p.tipo === "PARCELADA" && moeda !== "BRL") throw new Error("Parcelamento só existe em R$.");

  const itens: ItemCobranca[] = [
    {
      titulo: `CRM Fabra · ${plano.nome}`,
      valor: p.total,
      moeda,
      tipo: p.tipo,
      parcelas: p.parcelas,
      descricao: p.texto,
      planoId: plano.id,
    },
  ];
  if (comImplantacao) {
    itens.push({
      titulo: "CRM Fabra · Implantação",
      valor: IMPLANTACAO.valor[moeda],
      moeda,
      tipo: "AVULSA",
      descricao: moeda === "USD" ? "One-time setup fee." : "Implantação (cobrança única).",
      planoId: "implantacao",
    });
  }
  return itens;
}
