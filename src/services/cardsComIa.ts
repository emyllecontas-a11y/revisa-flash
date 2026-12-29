// Pede cards à IA (a partir de um trecho do PDF ou dos erros) e guarda na caixa de entrada.
import { guardarNaCaixa, textoDoErro } from '@/lib/caixaDeCards';
import { getDb } from '@/lib/db';
import { lerCards } from '@/lib/grifos';
import { perguntarIa } from '@/services/perguntarIa';

async function pedir(assunto: string, textos: string[]) {
  const r = await perguntarIa(
    {
      tarefa: 'cards_grifos',
      assunto: assunto.slice(0, 300),
      pergunta: 'cards',
      anotacoes: textos.map((texto, i) => ({ numero: i + 1, dia: '', texto })),
    },
    new AbortController().signal,
  );
  if (r.tipo === 'erro') {
    throw new Error(r.mensagem ?? (r.codigo === 'limite_diario' ? 'O limite gratuito de hoje acabou.' : 'A IA não respondeu.'));
  }
  const cards = lerCards(r.texto);
  if (!cards.length) throw new Error('A IA não conseguiu criar um card com esse trecho.');
  return cards;
}

export async function virarCard(fileId: string, trecho: string): Promise<number> {
  const db: any = await getDb();
  const arquivo = (await db.files.findOne(fileId).exec())?.toJSON();
  if (!arquivo) throw new Error('Não encontrei este PDF.');
  const topico = (await db.topics.findOne(arquivo.topico_id).exec())?.toJSON();
  const assunto = String(topico?.name ?? topico?.nome ?? arquivo.nome);
  return guardarNaCaixa(arquivo.user_id, await pedir(assunto, [trecho.slice(0, 1500)]), assunto, 'PDF');
}

const chaveFeitos = (userId: string) => `rf_cards_erros:${userId}`;

function errosFeitos(userId: string): string[] {
  try {
    return JSON.parse(localStorage.getItem(chaveFeitos(userId)) ?? '[]');
  } catch {
    return [];
  }
}

export async function errosSemCard(userId: string): Promise<any[]> {
  const db: any = await getDb();
  const feitos = new Set(errosFeitos(userId));
  return (await db.errors.find({ selector: { user_id: userId } }).exec())
    .map((d: any) => d.toJSON())
    .filter((e: any) => !e.isDeleted && !e.flashcardId && !feitos.has(e.id) && e.question)
    .sort((a: any, b: any) => String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? '')));
}

/** Até 10 erros da mesma área por vez, a começar pelo mais recente. */
export async function cardsDosErros(userId: string): Promise<number> {
  const pendentes = await errosSemCard(userId);
  if (!pendentes.length) return 0;
  const area = pendentes[0].area || pendentes[0].topic || 'Meus erros';
  const lote = pendentes.filter((e) => (e.area || e.topic || 'Meus erros') === area).slice(0, 10);
  const total = guardarNaCaixa(userId, await pedir(area, lote.map(textoDoErro)), area, 'Erro');
  localStorage.setItem(chaveFeitos(userId), JSON.stringify([...errosFeitos(userId), ...lote.map((e) => e.id)]));
  return total;
}
