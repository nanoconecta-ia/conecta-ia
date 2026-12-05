// Geometria de apresentação EPC: dados, nunca HTML/SVG de origem.
// O servidor ainda deve verificar o gate de acesso à mídia e o hash da imagem.
type Ponto = { x: number; y: number };
export type NoEpc = { no_id: string; pnc: string; vinculo_documentado: boolean; licenca_registrada: boolean; x?: number | null; y?: number | null; poligono?: unknown };
const normal = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 1;
function ponto(p: unknown): p is Ponto {
  if (!p || typeof p !== "object") return false;
  const q = p as Partial<Ponto>;
  return normal(q.x) && normal(q.y);
}
export function geometriaEpc(no: NoEpc, largura: number, altura: number) {
  if (no.vinculo_documentado !== true || no.licenca_registrada !== true ||
      !Number.isSafeInteger(largura) || largura <= 0 || !Number.isSafeInteger(altura) || altura <= 0) return null;
  const pin = normal(no.x) && normal(no.y) ? { cx: no.x * largura, cy: no.y * altura } : null;
  const p = no.poligono;
  let points: string | null = null;
  if (Array.isArray(p) && p.length >= 3 && p.length <= 64 && p.every(ponto)) {
    const unicos = new Set(p.map(q => String(q.x) + "," + String(q.y)));
    const area = p.reduce((s, q, i) => { const next = p[(i + 1) % p.length]; return s + q.x * next.y - next.x * q.y; }, 0);
    if (unicos.size === p.length && Math.abs(area) > Number.EPSILON) points = p.map(q => (q.x * largura) + "," + (q.y * altura)).join(" ");
  }
  if (!pin && !points) return null;
  return { id: no.no_id, pnc: no.pnc, viewBox: "0 0 " + largura + " " + altura, pin, points };
}
