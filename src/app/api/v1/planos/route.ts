import { ok, rota } from "@/lib/api";
import { IMPLANTACAO, PLANOS } from "@/lib/planos";

export const dynamic = "force-dynamic";

/** Tabela de planos (centavos, por moeda). Um agente lê aqui antes de propor preço. */
export const GET = rota(async () => ok({ implantacao: IMPLANTACAO, planos: PLANOS }));
