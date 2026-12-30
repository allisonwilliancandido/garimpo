import "server-only";

/** Cores e tamanho das imagens. O sharp vem junto com o Next; sem ele o raio-x segue, só não lê cor de imagem. */
async function lib() {
  try {
    return (await import("sharp")).default;
  } catch {
    return null;
  }
}

export type LeituraImagem = { /** Reduzida e sem metadados (local, câmera). */ dados: Buffer; cores: string[]; /** Poucas cores chapadas: é desenho de marca, não foto. */ pareceLogo: boolean; menorLado: number };

const hex = (r: number, g: number, b: number) => `#${[r, g, b].map((x) => Math.round(x).toString(16).padStart(2, "0")).join("")}`;
export const viva = (r: number, g: number, b: number) => {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return max > 50 && min < 225 && (max - min) / max > 0.28;
};

export async function lerImagem(b: Buffer, lado: number, formato: "png" | "jpeg"): Promise<LeituraImagem | null> {
  const sharp = await lib();
  if (!sharp) return null;
  try {
    const img = sharp(b, { limitInputPixels: 40_000_000 }).rotate();
    const m = await sharp(b, { limitInputPixels: 40_000_000 }).metadata();
    const dados = await (formato === "png" ? img.resize(lado, lado, { fit: "inside", withoutEnlargement: true }).png() : img.resize(lado, lado, { fit: "inside", withoutEnlargement: true }).flatten({ background: "#ffffff" }).jpeg({ quality: 84 })).toBuffer();
    const { data } = await sharp(b, { limitInputPixels: 40_000_000 }).resize(72, 72, { fit: "inside", kernel: "nearest" }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const baldes = new Map<number, [number, number, number, number]>();
    let visiveis = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 128) continue;
      visiveis++;
      const k = ((data[i] >> 5) << 6) | ((data[i + 1] >> 5) << 3) | (data[i + 2] >> 5);
      const x = baldes.get(k) ?? [0, 0, 0, 0];
      x[0] += data[i];
      x[1] += data[i + 1];
      x[2] += data[i + 2];
      x[3]++;
      baldes.set(k, x);
    }
    if (!visiveis) return { dados, cores: [], pareceLogo: false, menorLado: Math.min(m.width ?? 0, m.height ?? 0) };
    const ordem = [...baldes.values()].sort((x, y) => y[3] - x[3]);
    const cores: [number, number, number][] = [];
    for (const [r, g, bl, n] of ordem) {
      const c: [number, number, number] = [r / n, g / n, bl / n];
      if (n / visiveis < 0.03 || !viva(...c)) continue;
      if (cores.every((o) => Math.hypot(o[0] - c[0], o[1] - c[1], o[2] - c[2]) > 80)) cores.push(c);
      if (cores.length === 2) break;
    }
    return { dados, cores: cores.map((c) => hex(...c)), pareceLogo: ordem.slice(0, 4).reduce((t, x) => t + x[3], 0) / visiveis > 0.72, menorLado: Math.min(m.width ?? 0, m.height ?? 0) };
  } catch {
    return null;
  }
}
