import { StudyNote } from '@/services/notas/tipos';
import { normalizarTitulo } from '@/lib/notas/zettelkasten';

/** Calcula citações locais (citação, mesmo tópico/subtópico). */
export function calcularLigacoesLocais(
  nota: StudyNote,
  todasNotas: StudyNote[],
  cataplogo: any[] // Assumindo catálogo de assuntos
): { notaId: string; tipo: string }[] {
  // A lógica da Z1 já trata wikilinks e menções.
  // Aqui implementamos a nova regra de "Mesmo Assunto" (não sugerido).
  const ligacoes: { notaId: string; tipo: string }[] = [];
  
  // Exemplo simples: notas no mesmo tópico/subtópico que não são a própria
  const topicos = nota.vinculos.filter(v => v.tipo === 'topico' || v.tipo === 'subtopico');
  
  for (const t of topicos) {
    for (const n of todasNotas) {
      if (n.id === nota.id) continue;
      if (n.vinculos.some(v => v.alvo_id === t.alvo_id)) {
        ligacoes.push({ notaId: n.id, tipo: 'mesmo_assunto' });
      }
    }
  }
  
  return Array.from(new Map(ligacoes.map(l => [l.notaId, l])).values());
}
