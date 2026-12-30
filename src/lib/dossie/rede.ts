import "server-only";

import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import { BlockList, isIP } from "node:net";
import { brotliDecompressSync, gunzipSync, inflateSync } from "node:zlib";

/**
 * Baixar algo de um endereço que veio de fora (site do lead). O endereço é dele, então não pode servir para
 * alcançar a sua rede: só http(s) nas portas comuns e só IP público, conferido na hora de conectar e de novo a cada
 * redirecionamento.
 */
export class RedeErro extends Error {}

const V4 = new BlockList();
for (const [ip, n] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 3]] as const) V4.addSubnet(ip, n, "ipv4");
const V6 = new BlockList();
// Só o que é roteável na internet, menos túneis que escondem um IPv4 dentro.
V6.addSubnet("2000::", 3, "ipv6");
const V6_FORA = new BlockList();
for (const [ip, n] of [["2001::", 23], ["2001:db8::", 32], ["2002::", 16]] as const) V6_FORA.addSubnet(ip, n, "ipv6");

export function ipPublico(ip: string): boolean {
  const v = isIP(ip);
  if (v === 4) return !V4.check(ip, "ipv4");
  return v === 6 && V6.check(ip, "ipv6") && !V6_FORA.check(ip, "ipv6");
}

const lookup: http.RequestOptions["lookup"] = (host, opcoes, pronto) => {
  dns.lookup(host, { ...opcoes, all: true }, (erro, lista) => {
    if (erro) return pronto(erro, "", 4);
    if (!lista.length || lista.some((x) => !ipPublico(x.address))) return pronto(new RedeErro("endereço interno"), "", 4);
    if (opcoes.all) (pronto as unknown as (e: null, l: dns.LookupAddress[]) => void)(null, lista);
    else pronto(null, lista[0].address, lista[0].family);
  });
};

function conferir(u: URL) {
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new RedeErro("protocolo");
  if (u.port || u.username || u.password) throw new RedeErro("endereço fora do comum");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host) && !ipPublico(host)) throw new RedeErro("endereço interno");
}

export type Baixado = { url: string; tipo: string; dados: Buffer };

function pedir(u: URL, max: number, ate: number): Promise<Baixado | URL> {
  return new Promise((resolve, reject) => {
    const req = (u.protocol === "https:" ? https : http).get(u, { lookup, headers: { "user-agent": "Mozilla/5.0 (compatible; Garimpo)", accept: "*/*", "accept-encoding": "gzip, br", "accept-language": "pt-BR,pt;q=0.9,en;q=0.7,es;q=0.6" } }, (r) => {
      const status = r.statusCode ?? 0;
      if (status >= 300 && status < 400 && r.headers.location) {
        r.destroy();
        clearTimeout(prazo);
        try {
          return resolve(new URL(r.headers.location, u));
        } catch {
          return reject(new RedeErro("redirecionamento inválido"));
        }
      }
      if (status !== 200) {
        r.destroy();
        clearTimeout(prazo);
        return reject(new RedeErro(`HTTP ${status}`));
      }
      const partes: Buffer[] = [];
      let total = 0;
      r.on("data", (p: Buffer) => {
        total += p.length;
        if (total > max) return r.destroy(new RedeErro("arquivo grande demais"));
        partes.push(p);
      });
      r.on("error", (e) => (clearTimeout(prazo), reject(e)));
      r.on("end", () => {
        clearTimeout(prazo);
        try {
          const b = Buffer.concat(partes);
          const como = r.headers["content-encoding"];
          const o = { maxOutputLength: max * 4 };
          resolve({ url: u.href, tipo: (r.headers["content-type"] ?? "").toLowerCase(), dados: como === "gzip" ? gunzipSync(b, o) : como === "br" ? brotliDecompressSync(b, o) : como === "deflate" ? inflateSync(b, o) : b });
        } catch (e) {
          reject(e);
        }
      });
    });
    const prazo = setTimeout(() => req.destroy(new RedeErro("demorou demais")), Math.max(1, ate - Date.now()));
    req.on("error", (e) => (clearTimeout(prazo), reject(e)));
  });
}

export async function baixar(endereco: string, { max = 1_500_000, prazoMs = 15_000 } = {}): Promise<Baixado> {
  const ate = Date.now() + prazoMs;
  let u = new URL(endereco);
  for (let i = 0; i < 5; i++) {
    conferir(u);
    const r = await pedir(u, max, ate);
    if (!(r instanceof URL)) return r;
    u = r;
  }
  throw new RedeErro("redirecionamentos demais");
}
