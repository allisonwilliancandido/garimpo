import { tr } from "@/lib/i18n";
import { ExternalLink } from "lucide-react";

import { descartarProposta, novaProposta, propostaNaConversa } from "@/acoes/dossie";
import { Copiar, Enviar, Form } from "@/components/cliente";
import { Gaveta } from "@/components/gaveta";
import { Campo, dataHora } from "@/components/ui";
import type { Proposta } from "@/generated/prisma/client";

type Props = { negocio: { id: string; nome: string }; propostas: Proposta[]; base: string; produtos: { id: string; nome: string }[]; sugestao: { problema: string; solucao: string; produtoId: string | null } };

/** As propostas do negócio. O preço não é digitado aqui: vem do produto. */
export function PropostasNegocio({ negocio, propostas, base, produtos, sugestao }: Props) {
  return (
    <section>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-[20px]">{tr("Propostas")}</h2>
        {produtos.length > 0 && (
          <Gaveta rotulo={tr("Nova proposta")} botao="btn btn-linha btn-sm" titulo={tr("Proposta para {0}", negocio.nome)}>
            <Form acao={novaProposta.bind(null, negocio.id)} fecharAoSalvar className="flex flex-col gap-4">
              <Campo rotulo={tr("O que você oferece")} dica={tr("O preço vem do cadastro do produto.")}>
                <select name="produtoId" defaultValue={sugestao.produtoId ?? ""} className="campo">
                  {produtos.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nome}
                    </option>
                  ))}
                </select>
              </Campo>
              <Campo rotulo={tr("O que você observou")} dica={tr("O cliente vai ler. Só o que é verdade.")}>
                <textarea name="problema" rows={4} required minLength={10} maxLength={1000} defaultValue={sugestao.problema} className="campo" />
              </Campo>
              <Campo rotulo={tr("Como você resolve")} dica={tr("Vazio usa a descrição do produto.")}>
                <textarea name="solucao" rows={5} maxLength={2000} defaultValue={sugestao.solucao} className="campo" />
              </Campo>
              <Enviar className="btn btn-acao btn-lg">{tr("Criar proposta")}</Enviar>
            </Form>
          </Gaveta>
        )}
      </div>
      {propostas.length ? (
        <ul className="caixa divide-y divide-linha">
          {propostas.map((p) => {
            const vencida = p.expiraEm < new Date();
            return (
              <li key={p.id} className="folga-x py-4">
                <p className="text-[14px] font-semibold">{p.produtoNome}</p>
                <p className="mt-0.5 text-[14px] text-tinta-2">
                  {vencida ? tr("Vencida") : p.visitas ? tr("Aberta {0}x, última em {1}", p.visitas, dataHora(p.vistaEm!)) : tr("Ainda não foi aberta")}
                </p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <a href={`/proposta/${p.token}`} target="_blank" rel="noreferrer" className="btn btn-linha btn-sm">
                    <ExternalLink className="h-3.5 w-3.5" /> {tr("Abrir")}
                  </a>
                  <Copiar texto={`${base}/proposta/${p.token}`} rotulo={tr("Copiar link")} />
                  {!vencida && (
                    <Form acao={propostaNaConversa.bind(null, p.id)} className="contents">
                      <Enviar className="btn btn-linha btn-sm">{tr("Levar para a conversa")}</Enviar>
                    </Form>
                  )}
                  <form action={descartarProposta.bind(null, p.id)}>
                    <button className="btn btn-fantasma btn-sm text-tinta-2">{tr("Descartar")}</button>
                  </form>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="caixa folga-x py-6 text-[14px] text-tinta-2">{produtos.length ? tr("Nenhuma proposta ainda.") : tr("Cadastre o que você vende em Produtos.")}</p>
      )}
    </section>
  );
}
