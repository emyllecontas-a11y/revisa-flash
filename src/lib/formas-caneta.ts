// Geometria do lápis: reconhece reta, retângulo e elipse e simplifica traços.
// Tudo em pixels (x, y já multiplicados pela largura/altura da camada).

export interface P { x: number; y: number }

// Reta: só vale se o traço já for "quase uma reta" (senão estragaria a letra)
export const RETA_MIN_PX = 60;   // traço mais curto que isso nunca vira reta (letras, sinais de + e -)
export const RETA_DESVIO = 0.08; // quanto pode "embarrigar" em relação ao comprimento (8%)

// Formas fechadas (círculo/elipse e retângulo)
const FORMA_MIN_COMP = 120;      // comprimento mínimo do traço
const FORMA_MIN_LADO = 40;       // menor lado mínimo da caixa que envolve o traço
const FORMA_FECHAMENTO = 0.2;    // início e fim precisam estar a até 20% do comprimento um do outro

export const distPontoSeg = (p: P, a: P, b: P): number => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  if (l2 === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
};

const orientacao = (a: P, b: P, c: P) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);

/** Menor distância entre dois segmentos (0 se se cruzam). */
export const distSegSeg = (a: P, b: P, c: P, d: P): number => {
  const o1 = orientacao(a, b, c);
  const o2 = orientacao(a, b, d);
  const o3 = orientacao(c, d, a);
  const o4 = orientacao(c, d, b);
  if (o1 * o2 < 0 && o3 * o4 < 0) return 0;
  return Math.min(distPontoSeg(a, c, d), distPontoSeg(b, c, d), distPontoSeg(c, a, b), distPontoSeg(d, a, b));
};

/** Ramer–Douglas–Peucker: devolve os índices dos pontos que valem a pena guardar. */
export function simplificar(pts: P[], eps: number): number[] {
  const n = pts.length;
  if (n <= 2) return pts.map((_, i) => i);
  const manter = new Uint8Array(n);
  manter[0] = 1;
  manter[n - 1] = 1;
  const pilha: [number, number][] = [[0, n - 1]];
  while (pilha.length) {
    const [i, j] = pilha.pop()!;
    let maior = 0;
    let onde = -1;
    for (let k = i + 1; k < j; k++) {
      const d = distPontoSeg(pts[k], pts[i], pts[j]);
      if (d > maior) { maior = d; onde = k; }
    }
    if (onde >= 0 && maior > eps) {
      manter[onde] = 1;
      pilha.push([i, onde], [onde, j]);
    }
  }
  const r: number[] = [];
  for (let i = 0; i < n; i++) if (manter[i]) r.push(i);
  return r;
}

/** O traço já é quase uma reta? (comprimento mínimo + desvio máximo em relação à corda) */
export function ehReta(pts: P[]): boolean {
  if (pts.length < 2) return false;
  const a = pts[0];
  const b = pts[pts.length - 1];
  const corda = Math.hypot(b.x - a.x, b.y - a.y);
  if (corda < RETA_MIN_PX) return false;
  let desvio = 0;
  for (const p of pts) {
    const d = Math.abs((b.x - a.x) * (a.y - p.y) - (a.x - p.x) * (b.y - a.y)) / corda;
    if (d > desvio) desvio = d;
  }
  return desvio <= corda * RETA_DESVIO;
}

/**
 * Traço fechado que parece um retângulo ou uma elipse (círculo incluído).
 * Devolve os pontos já "arrumados" ou null se não for nenhum dos dois.
 * A elipse reconhecida tem os eixos na horizontal/vertical.
 */
export function reconhecerFechada(pts: P[]): P[] | null {
  if (pts.length < 8) return null;
  let comp = 0;
  for (let i = 1; i < pts.length; i++) comp += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  if (comp < FORMA_MIN_COMP) return null;
  const a = pts[0];
  const b = pts[pts.length - 1];
  if (Math.hypot(b.x - a.x, b.y - a.y) > comp * FORMA_FECHAMENTO) return null;

  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minY = Math.min(...ys), maxY = Math.max(...ys);
  const bw = maxX - minX;
  const bh = maxY - minY;
  const lado = Math.min(bw, bh);
  if (lado < FORMA_MIN_LADO) return null;

  // Retângulo: todos os pontos junto da borda da caixa e passando perto dos quatro cantos
  const tol = lado * 0.08 + 2;
  const naBorda = pts.every((p) => Math.min(p.x - minX, maxX - p.x, p.y - minY, maxY - p.y) <= tol);
  const cantos: P[] = [
    { x: minX, y: minY }, { x: maxX, y: minY }, { x: maxX, y: maxY }, { x: minX, y: maxY },
  ];
  const passaPelosCantos = cantos.every((c) => pts.some((p) => Math.hypot(p.x - c.x, p.y - c.y) <= lado * 0.25));
  if (naBorda && passaPelosCantos) return [...cantos, cantos[0]];

  // Elipse: distância "normalizada" ao centro quase constante e volta completa
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const ra = bw / 2;
  const rb = bh / 2;
  const rs = pts.map((p) => Math.hypot((p.x - cx) / ra, (p.y - cy) / rb));
  const media = rs.reduce((s, r) => s + r, 0) / rs.length;
  const desvio = Math.sqrt(rs.reduce((s, r) => s + (r - media) ** 2, 0) / rs.length);
  if (Math.abs(media - 1) > 0.15 || desvio > 0.12) return null;

  const ang = pts.map((p) => Math.atan2((p.y - cy) / rb, (p.x - cx) / ra)).sort((u, v) => u - v);
  let maiorBuraco = ang[0] + 2 * Math.PI - ang[ang.length - 1];
  for (let i = 1; i < ang.length; i++) maiorBuraco = Math.max(maiorBuraco, ang[i] - ang[i - 1]);
  if (maiorBuraco > 1.2) return null;

  const n = Math.max(24, Math.min(120, Math.round((Math.PI * (ra + rb)) / 5)));
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = (2 * Math.PI * i) / n;
    return { x: cx + ra * Math.cos(t), y: cy + rb * Math.sin(t) };
  });
}
