import { tradutor } from "@/lib/i18n";
import { paginaSimples, respostaHtmlIsolada } from "@/lib/html-seguro";
import { renderizarProposta } from "@/lib/propostas";
import { usuarioAtual } from "@/lib/sessao";

export const dynamic = "force-dynamic";

/** Proposta que o cliente abre. Visita de quem está logado no painel não conta. */
export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const { html, idioma } = await renderizarProposta((await params).token, !(await usuarioAtual()));
  const t = tradutor(idioma);
  if (html === null) return respostaHtmlIsolada(paginaSimples(t("Página não encontrada"), t("Este link não existe ou foi retirado."), idioma), 404);
  if (html === "expirada") return respostaHtmlIsolada(paginaSimples(t("Proposta vencida"), t("O prazo desta proposta passou. Peça uma nova."), idioma), 410);
  return respostaHtmlIsolada(html);
}
