"use client";

import { useState } from "react";

import { Campo } from "@/components/ui";
import { dinheiro, IMPLANTACAO, itensDoPlano, MOEDAS, NOME_MOEDA, PLANOS, type Moeda } from "@/lib/planos";

/**
 * Campos do formulário de cobrança: um plano da tabela (valor, parcelas e
 * recorrência vêm da tabela) ou uma cobrança livre. Compartilhado entre
 * Cobranças e a ficha do negócio.
 */
export function CamposCobranca({ tituloPadrao = "" }: { tituloPadrao?: string }) {
  const [moeda, setMoeda] = useState<Moeda>("BRL");
  const [plano, setPlano] = useState("");
  const [implantacao, setImplantacao] = useState(false);

  let resumo: { linhas: { titulo: string; valor: string; nota: string }[]; erro?: string } | null = null;
  if (plano) {
    try {
      resumo = {
        linhas: itensDoPlano(plano, moeda, implantacao).map((i) => ({
          titulo: i.titulo,
          valor: dinheiro(i.valor, i.moeda),
          nota: i.tipo === "RECORRENTE" ? "por mês, assinatura automática" : i.tipo === "PARCELADA" ? `até ${i.parcelas}x no cartão (${dinheiro(i.valor / (i.parcelas ?? 1), i.moeda)} cada)` : "pagamento único",
        })),
      };
    } catch (e) {
      resumo = { linhas: [], erro: e instanceof Error ? e.message : String(e) };
    }
  }

  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <Campo rotulo="Moeda">
          <select name="moeda" className="campo" value={moeda} onChange={(e) => setMoeda(e.target.value as Moeda)}>
            {MOEDAS.map((m) => (
              <option key={m} value={m}>
                {NOME_MOEDA[m]}
              </option>
            ))}
          </select>
        </Campo>
        <Campo rotulo="Plano">
          <select name="plano" className="campo" value={plano} onChange={(e) => setPlano(e.target.value)}>
            <option value="">Valor livre</option>
            {PLANOS.map((p) => (
              <option key={p.id} value={p.id} disabled={!p.preco[moeda]}>
                {p.nome}
                {p.preco[moeda] ? "" : " (não existe nesta moeda)"}
              </option>
            ))}
          </select>
        </Campo>
      </div>

      {plano ? (
        <>
          <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-linha px-4 py-3 has-[:checked]:border-acao has-[:checked]:bg-acao-suave">
            <input type="checkbox" name="implantacao" checked={implantacao} onChange={(e) => setImplantacao(e.target.checked)} className="accent-[var(--acao)]" />
            <span>
              <span className="block text-[14px] font-semibold">Incluir implantação ({dinheiro(IMPLANTACAO.valor[moeda], moeda)})</span>
              <span className="block text-[12px] text-tinta-3">Opcional. Sai em um link separado, à vista. Sem ela, o cliente configura sozinho.</span>
            </span>
          </label>
          {resumo?.erro ? (
            <p className="text-[13px] text-erro">{resumo.erro}</p>
          ) : (
            <ul className="divide-y divide-linha rounded-xl border border-linha">
              {resumo?.linhas.map((l) => (
                <li key={l.titulo} className="flex items-baseline justify-between gap-3 px-4 py-2.5 text-[14px]">
                  <span>
                    {l.titulo}
                    <span className="block text-[12px] text-tinta-3">{l.nota}</span>
                  </span>
                  <span className="num font-medium">{l.valor}</span>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : (
        <>
          <Campo rotulo="O que está cobrando">
            <input name="titulo" className="campo" defaultValue={tituloPadrao} placeholder="Consultoria avulsa" required />
          </Campo>
          <Campo rotulo={`Valor (${moeda === "USD" ? "US$" : "R$"})`}>
            <input name="valor" className="campo num" inputMode="decimal" placeholder="497,00" required />
          </Campo>
        </>
      )}
    </>
  );
}
