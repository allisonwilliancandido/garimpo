import { tr } from "@/lib/i18n";
import { ExternalLink } from "lucide-react";

import { buscarDossie, confirmarPerfil, dispensarDossie, perguntarAoLead } from "@/acoes/dossie";
import { Atualizar, Enviar, Form } from "@/components/cliente";
import { FormDossie } from "@/components/dossie";
import { Gaveta } from "@/components/gaveta";
import type { Dossie } from "@/generated/prisma/client";
import { avaliar, CAMPOS, emAndamento, IDS_CAMPOS, lerAnalise, lerCampos, lerCores, lerFontes, lerFotos, NOME_FONTE, NOME_ORIGEM, type Prova } from "@/lib/dossie/campos";
import { urlMidia } from "@/lib/midia";
import { linkInstagram } from "@/lib/site";

const Trecho = ({ p }: { p: Prova }) => (
  <span className="mt-0.5 block text-[13px] text-tinta-3">
    “{p.trecho}” · {NOME_FONTE[p.fonte] ?? p.fonte}
  </span>
);

/** O raio-x na página do negócio: o que já se sabe, de onde veio e o que falta. */
export function DossieNegocio({ negocio, dossie, aberto, comIa, produtos }: { comIa: boolean; produtos: { id: string; nome: string }[]; negocio: { id: string; nome: string; instagram: string | null }; dossie: Dossie | null; aberto: boolean }) {
  const campos = lerCampos(dossie?.campos);
  const logo = urlMidia(dossie?.logo);
  const fotos = lerFotos(dossie?.fotos).map((arquivo) => ({ arquivo, url: urlMidia(arquivo)! }));
  const { estado, essenciais, outros } = avaliar(campos, dossie?.logo);
  const buscando = emAndamento(dossie?.fase);
  const fontes = lerFontes(dossie?.fontes);
  const analise = lerAnalise(dossie?.analise);
  const o = analise.oportunidade;
  const combina = produtos.find((p) => p.id === o?.produtoId);
  const selo = buscando ? { classe: "selo-info", nome: dossie?.fase === "FILA" ? tr("Na fila") : tr("Buscando…") } : { PRECISA: { classe: "selo-alerta", nome: tr("Precisa de você") }, PARCIAL: { classe: "selo-info", nome: tr("Parcial") }, COMPLETO: { classe: "selo-ok", nome: tr("Completo") } }[estado];
  const perfil = linkInstagram(negocio.instagram);
  const sabidos = CAMPOS.filter((c) => campos[c.id]);
  const falta = [...essenciais, ...outros];
  return (
    <section className="caixa folga" id="raio-x">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-[20px]">{tr("Raio-X")}</h2>
        <span className={`selo ${selo.classe}`}>{selo.nome}</span>
      </div>
      {buscando && <Atualizar segundos={dossie?.fase === "FILA" && dossie.aviso ? 60 : 6} />}
      {dossie?.aviso && <p className="mb-4 rounded-xl bg-rebaixo/60 px-3.5 py-3 text-[14px] text-tinta-2">{dossie.aviso}</p>}
      {!negocio.instagram && !!fontes.candidatos?.length && (
        <div className="mb-4">
          <p className="text-[14px] font-semibold">{tr("Qual é o Instagram dele?")}</p>
          <ul className="mt-2 flex flex-col gap-2">
            {fontes.candidatos.map((c) => (
              <li key={c.perfil} className="flex flex-wrap items-center gap-2 rounded-xl border border-linha px-3.5 py-2.5 text-[14px]">
                <span className="min-w-0 flex-1">
                  <a href={linkInstagram(c.perfil) ?? "#"} target="_blank" rel="noreferrer" className="link font-semibold">
                    {c.perfil}
                  </a>
                  <span className="block text-[13px] text-tinta-3">{c.porque.split(", ").map((x) => tr(x)).join(", ")}</span>
                </span>
                <form action={confirmarPerfil.bind(null, negocio.id, c.perfil, true)}>
                  <button className="btn btn-acao btn-sm">{tr("É dele")}</button>
                </form>
                <form action={confirmarPerfil.bind(null, negocio.id, c.perfil, false)}>
                  <button className="btn btn-fantasma btn-sm">{tr("Não é")}</button>
                </form>
              </li>
            ))}
          </ul>
        </div>
      )}
      {o && (
        <div className="mb-4 rounded-xl border border-linha px-3.5 py-3 text-[14px]">
          <p className="text-tinta-2">{tr("Oportunidade")}</p>
          <p className="mt-0.5 font-semibold">{o.problema}</p>
          <Trecho p={o.prova} />
          {combina && <p className="mt-1.5">{tr("Combina com {0}.", combina.nome)}</p>}
        </div>
      )}
      {(logo || fotos.length > 0) && (
        <div className="mb-4 flex flex-wrap gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {logo && <img src={logo} alt={tr("Logo de {0}", negocio.nome)} className="h-16 w-16 rounded-xl border border-linha bg-white object-contain" />}
          {fotos.map((f) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={f.arquivo} src={f.url} alt="" loading="lazy" className="h-16 w-16 rounded-xl border border-linha object-cover" />
          ))}
        </div>
      )}
      {sabidos.length > 0 && (
        <dl className="mb-4 flex flex-col gap-3 text-[14px]">
          {sabidos.map((c) => (
            <div key={c.id}>
              <dt className="text-tinta-2">
                {c.nome} <small className="text-[13px] text-tinta-3">· {NOME_ORIGEM[campos[c.id]!.origem] ?? campos[c.id]!.origem}</small>
              </dt>
              {c.id === "cores" ? (
                <dd className="mt-1.5 flex flex-wrap gap-2">
                  {lerCores(campos.cores!.valor).map((cor) => (
                    <span key={cor} className="inline-flex items-center gap-1.5">
                      <i aria-hidden className="h-6 w-6 rounded-lg border border-linha" style={{ background: cor }} />
                      <span className="num text-[13px]">{cor}</span>
                    </span>
                  ))}
                </dd>
              ) : (
                <dd className="whitespace-pre-line break-words">
                  {campos[c.id]!.valor}
                  {campos[c.id]!.origem === "ia" && analise.provas?.[c.id]?.slice(0, 1).map((p) => <Trecho key={p.trecho} p={p} />)}
                </dd>
              )}
            </div>
          ))}
        </dl>
      )}
      {falta.length > 0 && <p className="mb-4 text-[14px] text-tinta-2">{tr("Falta: {0}.", falta.map((f) => f.toLowerCase()).join(", "))}</p>}
      <div className="flex flex-wrap gap-2">
        <Gaveta key={dossie?.atualizadoEm.getTime() ?? 0} rotulo={estado === "COMPLETO" ? tr("Editar") : tr("Completar")} icone="busca" botao={`btn btn-sm ${estado === "PRECISA" ? "btn-acao" : "btn-linha"}`} titulo={tr("Raio-X de {0}", negocio.nome)} iniciaAberta={aberto && estado === "PRECISA"}>
          <FormDossie comIa={comIa} negocioId={negocio.id} instagram={negocio.instagram} valores={Object.fromEntries(IDS_CAMPOS.map((id) => [id, campos[id]?.valor]))} logo={logo} fotos={fotos} />
        </Gaveta>
        {!buscando && (
          <Form acao={buscarDossie.bind(null, negocio.id)} className="contents">
            <Enviar className="btn btn-linha btn-sm" pendente={tr("Pedindo…")}>
              {dossie && dossie.fase !== "PARADA" ? tr("Buscar de novo") : tr("Buscar sozinho")}
            </Enviar>
          </Form>
        )}
        {!buscando && falta.length > 0 && (
          <Form acao={perguntarAoLead.bind(null, negocio.id)} className="contents">
            <Enviar className="btn btn-linha btn-sm">{tr("Perguntar ao cliente")}</Enviar>
          </Form>
        )}
        {perfil && (
          <a href={perfil} target="_blank" rel="noreferrer" className="btn btn-linha btn-sm">
            <ExternalLink className="h-3.5 w-3.5" /> {tr("Abrir Instagram")}
          </a>
        )}
        {estado === "PRECISA" && dossie && (
          <form action={dispensarDossie.bind(null, negocio.id, !dossie.dispensado)}>
            <button className="btn btn-fantasma btn-sm">{dossie.dispensado ? tr("Voltar a pedir") : tr("Seguir sem completar")}</button>
          </form>
        )}
      </div>
    </section>
  );
}
