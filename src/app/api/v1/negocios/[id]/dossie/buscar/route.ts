import { ErroApi, ok, rota } from "@/lib/api";
import { db } from "@/lib/db";
import { pedirColeta } from "@/lib/dossie/coleta";

export const dynamic = "force-dynamic";

/** Põe o raio-x na fila (site, Instagram e análise). Respeita os limites do dia em Travas. */
export const POST = rota<{ id: string }>(async (_, __, { id }) => {
  if (!(await db.negocio.count({ where: { id } }))) throw new ErroApi(404, "nao_encontrado", "Negócio não encontrado.");
  return ok({ naFila: await pedirColeta(id) }, 202);
});
