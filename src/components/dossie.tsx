"use client";

import { tr } from "@/lib/i18n";
import { ImagePlus, Plus, X } from "lucide-react";
import { useRef, useState, useTransition } from "react";

import { lerComIa, salvarDossie } from "@/acoes/dossie";
import { Enviar, Form, tentar } from "@/components/cliente";
import { Campo } from "@/components/ui";
import { CAMPOS, lerCores, MAX_CAMPO, MAX_FOTOS, type CampoId } from "@/lib/dossie/campos";

/** Reduz no navegador antes de enviar: foto de celular passa fácil de 5 MB. O logo sai em PNG para não perder o fundo transparente. */
async function reduzir(arquivo: File, lado: number, tipo: "image/jpeg" | "image/png"): Promise<File> {
  const img = await createImageBitmap(arquivo);
  const e = Math.min(1, lado / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(img.width * e));
  c.height = Math.max(1, Math.round(img.height * e));
  const x = c.getContext("2d")!;
  if (tipo === "image/jpeg") {
    x.fillStyle = "#fff";
    x.fillRect(0, 0, c.width, c.height);
  }
  x.drawImage(img, 0, 0, c.width, c.height);
  const b = await new Promise<Blob | null>((r) => c.toBlob(r, tipo, 0.85));
  if (!b) throw new Error("imagem");
  return new File([b], tipo === "image/png" ? "logo.png" : "foto.jpg", { type: tipo });
}

function Imagens({ nome, rotulo, varias = false, vagas }: { nome: "logo" | "fotos"; rotulo: string; varias?: boolean; vagas: number }) {
  const [vistas, setVistas] = useState<string[]>([]);
  const [erro, setErro] = useState("");
  const campo = useRef<HTMLInputElement>(null);
  async function escolher(lista: FileList | null) {
    setErro("");
    vistas.forEach((v) => URL.revokeObjectURL(v));
    setVistas([]);
    const originais = [...(lista ?? [])];
    if (!originais.length || !campo.current) return;
    const cabem = new DataTransfer();
    try {
      for (const a of originais.slice(0, vagas)) cabem.items.add(await reduzir(a, nome === "logo" ? 800 : 1600, nome === "logo" ? "image/png" : "image/jpeg"));
    } catch {
      campo.current.value = "";
      return setErro(tr("Não consegui abrir essa imagem. Use JPG, PNG ou WebP."));
    }
    campo.current.files = cabem.files;
    setVistas([...cabem.files].map((a) => URL.createObjectURL(a)));
    if (originais.length > vagas) setErro(tr("Cabem só mais {0}. O resto ficou de fora.", vagas));
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      {vistas.map((v) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={v} src={v} alt="" className="h-16 w-16 rounded-xl border border-linha bg-white object-contain" />
      ))}
      <label className="btn btn-linha btn-sm cursor-pointer focus-within:outline focus-within:outline-2">
        <ImagePlus className="h-4 w-4" /> {rotulo}
        <input ref={campo} type="file" name={nome} accept="image/jpeg,image/png,image/webp" multiple={varias} className="sr-only" onChange={(e) => void escolher(e.target.files)} />
      </label>
      {erro && <p role="alert" className="w-full text-[13px] text-erro">{erro}</p>}
    </div>
  );
}

function Cores({ iniciais }: { iniciais: string[] }) {
  const [cores, setCores] = useState(iniciais);
  return (
    <div role="group" aria-label={tr("Cores da marca")}>
      <span className="mb-1.5 block text-[13px] font-medium text-tinta-2">{tr("Cores da marca")}</span>
      <input type="hidden" name="cores" value={cores.join(",")} />
      <div className="flex flex-wrap items-center gap-2">
        {cores.map((c, i) => (
          <span key={i} className="inline-flex items-center gap-1 rounded-xl border border-linha p-1">
            <input type="color" value={c} aria-label={tr("Cor {0}", i + 1)} onChange={(e) => setCores(cores.map((x, j) => (j === i ? e.target.value : x)))} className="h-9 w-10 cursor-pointer border-0 bg-transparent" />
            <button type="button" className="btn btn-fantasma btn-sm h-8 w-8 p-0" aria-label={tr("Tirar cor {0}", i + 1)} onClick={() => setCores(cores.filter((_, j) => j !== i))}>
              <X className="h-3.5 w-3.5" />
            </button>
          </span>
        ))}
        {cores.length < 4 && (
          <button type="button" className="btn btn-linha btn-sm" onClick={() => setCores([...cores, "#888888"])}>
            <Plus className="h-4 w-4" /> {tr("Cor")}
          </button>
        )}
      </div>
      <span className="mt-1 block text-[13px] text-tinta-3">{CAMPOS.find((c) => c.id === "cores")!.dica}</span>
    </div>
  );
}

/** Print do perfil ou bio colada: a IA preenche os campos vazios e você confere antes de salvar. */
function LerComIa({ negocioId, aoLer }: { negocioId: string; aoLer: (v: Partial<Record<CampoId, string>>) => void }) {
  const [lendo, comecar] = useTransition();
  const [aviso, setAviso] = useState<{ ok: boolean; mensagem?: string } | null>(null);
  const texto = useRef<HTMLTextAreaElement>(null);
  const prints = useRef<HTMLInputElement>(null);
  const [quantos, setQuantos] = useState(0);
  const ler = () =>
    comecar(async () => {
      setAviso(null);
      const f = new FormData();
      f.set("texto", texto.current?.value ?? "");
      try {
        for (const a of [...(prints.current?.files ?? [])].slice(0, 3)) f.append("prints", await reduzir(a, 1600, "image/jpeg"));
      } catch {
        return setAviso({ ok: false, mensagem: tr("Não consegui abrir essa imagem. Use JPG, PNG ou WebP.") });
      }
      const r = await tentar(lerComIa(negocioId, f));
      if (r?.ok && r.dados) aoLer(r.dados as Partial<Record<CampoId, string>>);
      setAviso(r);
    });
  return (
    <details className="rounded-xl border border-linha px-4 py-3">
      <summary className="cursor-pointer text-[14px] font-semibold">{tr("Preencher com um print ou texto")}</summary>
      <div className="mt-3 flex flex-col gap-3">
        <textarea ref={texto} rows={3} maxLength={4000} className="campo" aria-label={tr("Texto do perfil")} placeholder={tr("Cole a bio ou o texto do site")} />
        <div className="flex flex-wrap items-center gap-2">
          <label className="btn btn-linha btn-sm cursor-pointer focus-within:outline focus-within:outline-2">
            <ImagePlus className="h-4 w-4" /> {quantos ? tr("{0} de 3 prints", quantos) : tr("Escolher prints (até 3)")}
            <input ref={prints} type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" onChange={(e) => setQuantos(Math.min(3, e.target.files?.length ?? 0))} />
          </label>
          <button type="button" className="btn btn-acao btn-sm" disabled={lendo} onClick={ler}>
            {lendo ? tr("Lendo…") : tr("Ler com a IA")}
          </button>
        </div>
        {aviso?.mensagem && <p role={aviso.ok ? "status" : "alert"} className={`text-[13px] ${aviso.ok ? "text-ok" : "text-erro"}`}>{aviso.mensagem}</p>}
      </div>
    </details>
  );
}

type Props = { /** Tem IA ligada para ler prints. */ comIa: boolean; negocioId: string; instagram: string | null; valores: Partial<Record<CampoId, string>>; logo: string | null; fotos: { arquivo: string; url: string }[] };

/** Primeiro o que falta; o que já se sabe fica recolhido embaixo, para corrigir. */
export function FormDossie({ comIa, negocioId, instagram, valores, logo, fotos }: Props) {
  const [lido, setLido] = useState<{ vez: number; valores: Partial<Record<CampoId, string>> }>({ vez: 0, valores: {} });
  const campo = (c: (typeof CAMPOS)[number]) =>
    c.id === "cores" ? (
      <Cores key={`${c.id}${lido.vez}`} iniciais={lerCores(valores.cores || lido.valores.cores)} />
    ) : (
      <Campo key={`${c.id}${valores[c.id] ? "" : lido.vez}`} rotulo={c.essencial ? tr("{0} (essencial)", c.nome) : c.nome} dica={c.dica}>
        <textarea name={c.id} rows={c.linhas} maxLength={MAX_CAMPO} defaultValue={valores[c.id] || lido.valores[c.id] || ""} className="campo" />
      </Campo>
    );
  const faltam = CAMPOS.filter((c) => !valores[c.id]);
  const sabidos = CAMPOS.filter((c) => valores[c.id]);
  return (
    <Form acao={salvarDossie.bind(null, negocioId)} fecharAoSalvar className="flex flex-col gap-4">
      <Campo rotulo="Instagram" dica={tr("@perfil ou o link.")}>
        <input name="instagram" defaultValue={instagram ?? ""} className="campo" placeholder="@" autoCapitalize="none" />
      </Campo>
      {comIa && faltam.length > 0 && <LerComIa negocioId={negocioId} aoLer={(v) => setLido((x) => ({ vez: x.vez + 1, valores: v }))} />}
      {faltam.map(campo)}
      <div role="group" aria-label={tr("Logo")}>
        <span className="mb-1.5 block text-[13px] font-medium text-tinta-2">{tr("Logo")}</span>
        {logo && (
          <label className="mb-2 flex items-center gap-3 text-[14px]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={logo} alt="" className="h-16 w-16 rounded-xl border border-linha bg-white object-contain" />
            <input type="checkbox" name="semLogo" /> {tr("Tirar")}
          </label>
        )}
        <Imagens nome="logo" rotulo={logo ? tr("Trocar logo") : tr("Escolher logo")} vagas={1} />
      </div>
      <div role="group" aria-label={tr("Fotos")}>
        <span className="mb-1.5 block text-[13px] font-medium text-tinta-2">{tr("Fotos do negócio (até {0})", MAX_FOTOS)}</span>
        {fotos.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-3">
            {fotos.map((f) => (
              <label key={f.arquivo} className="grid justify-items-center gap-1 text-[13px]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={f.url} alt="" className="h-16 w-16 rounded-xl border border-linha object-cover" />
                <span>
                  <input type="checkbox" name="fotoFora" value={f.arquivo} /> {tr("Tirar")}
                </span>
              </label>
            ))}
          </div>
        )}
        {fotos.length < MAX_FOTOS && <Imagens nome="fotos" rotulo={tr("Escolher fotos")} varias vagas={MAX_FOTOS - fotos.length} />}
      </div>
      {sabidos.length > 0 && (
        <details>
          <summary className="cursor-pointer text-[14px] font-semibold">{tr("Corrigir o que já está preenchido ({0})", sabidos.length)}</summary>
          <div className="mt-4 flex flex-col gap-4">{sabidos.map(campo)}</div>
        </details>
      )}
      <Enviar className="btn btn-acao btn-lg" pendente={tr("Salvando…")}>
        {tr("Salvar")}
      </Enviar>
    </Form>
  );
}
