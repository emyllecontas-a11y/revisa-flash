// Regras da V3 do assistente. Funções puras: não leem o banco, não usam rede e não gravam.
import { marcadorFalado } from '@/lib/notas/marcadores';
import { detectarDuplicatas, extrairTituloNota } from '@/lib/notas/zettelkasten';
import { gerarChaveConceito } from '@/lib/zettel/conceitos';

/** "Errei porque ..." dito no começo. "Anote: errei ..." continua sendo anotação. */
export function ehMotivoDeErro(frase: string): boolean {
  return marcadorFalado(frase) === 'errei' && frase.trim().split(/\s+/).length > 1;
}

export interface NotaParecida {
  id: string;
  titulo: string;
  status: 'identica' | 'parecida';
}

// Sem acento, minúscula e no singular
const chave = gerarChaveConceito;

/** Notas que já falam do assunto: no máximo 5, as de mesmo título primeiro. */
export function notasParecidas(
  assunto: string,
  notas: { id: string; texto: string; conflito_de?: string | null; updated_at?: string }[],
): NotaParecida[] {
  const alvo = chave(assunto);
  if (alvo.length < 3) return [];
  const vivas = notas
    .filter((n) => !n.conflito_de && n.texto.trim())
    .sort((a, b) => (b.updated_at ?? '').localeCompare(a.updated_at ?? ''));
  const quase = new Set(detectarDuplicatas({ id: '', texto: assunto }, vivas).map((d) => d.notaId));
  const achadas: NotaParecida[] = [];
  for (const n of vivas) {
    const titulo = extrairTituloNota(n.texto, n.id);
    const texto = chave(n.texto);
    const identica = chave(titulo) === alvo || texto === alvo;
    if (identica || quase.has(n.id) || ` ${texto} `.includes(` ${alvo} `)) {
      achadas.push({ id: n.id, titulo, status: identica ? 'identica' : 'parecida' });
    }
  }
  return achadas.sort((a, b) => Number(b.status === 'identica') - Number(a.status === 'identica')).slice(0, 5);
}
