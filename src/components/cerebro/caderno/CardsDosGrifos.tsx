// A IA sugere flashcards a partir dos grifos. Nada é salvo antes de você aprovar.
import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useFlashcardContext } from '@/contexts/FlashcardContext';
import { montarLotes } from '@/lib/caderno/caderno';
import { getDb } from '@/lib/db';
import { lerCards } from '@/lib/grifos';
import type { StudyNote } from '@/services/notas/tipos';
import { perguntarIa } from '@/services/perguntarIa';

interface Sugestao { frente: string; verso: string; usar: boolean }

const POR_VEZ = 10;
const NOVO = '';
const campo = 'w-full rounded-md border border-border bg-background px-2 py-1 text-sm';

function lerFeitos(chave: string): string[] {
  try {
    return JSON.parse(localStorage.getItem(chave) ?? '[]');
  } catch {
    return [];
  }
}

export function CardsDosGrifos({ userId, assunto, grifos }: { userId: string; assunto: string; grifos: StudyNote[] }) {
  const { decks, createDeck, addCard } = useFlashcardContext();
  const chave = `rf_cards_grifos:${userId}`;
  const [feitos, setFeitos] = useState(() => lerFeitos(chave));
  const [sugestoes, setSugestoes] = useState<Sugestao[]>([]);
  const [enviados, setEnviados] = useState<string[]>([]);
  const [baralho, setBaralho] = useState(NOVO);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState('');

  // A marca inclui o texto e a cor: se o grifo mudar, ele volta a contar
  const marca = (g: StudyNote) => `${g.id}|${g.marcadores.join()}|${g.texto}`;
  const novos = grifos.filter((g) => !feitos.includes(marca(g)));

  const sugerir = async () => {
    const lote = novos.slice(0, POR_VEZ);
    const pedacos = montarLotes(lote).lotes[0] ?? [];
    setOcupado(true);
    setAviso('');
    const r = await perguntarIa(
      {
        tarefa: 'cards_grifos',
        assunto: assunto.slice(0, 300),
        pergunta: 'cards',
        anotacoes: pedacos.map(({ numero, dia, texto }) => ({ numero, dia, texto })),
      },
      new AbortController().signal,
    );
    setOcupado(false);
    if (r.tipo === 'erro') {
      return setAviso(r.mensagem ?? (r.codigo === 'limite_diario' ? 'O limite gratuito de hoje acabou.' : 'A IA não respondeu. Nada foi salvo.'));
    }
    const cards = lerCards(r.texto);
    if (!cards.length) return setAviso('A IA não devolveu cards. Tente de novo.');
    setEnviados(lote.map(marca));
    setSugestoes(cards.map((c) => ({ ...c, usar: true })));
  };

  const mudar = (i: number, m: Partial<Sugestao>) => setSugestoes((s) => s.map((x, j) => (j === i ? { ...x, ...m } : x)));

  const criar = async () => {
    setOcupado(true);
    setAviso('');
    let restantes = sugestoes.filter((s) => s.usar && s.frente.trim() && s.verso.trim());
    const total = restantes.length;
    try {
      let deckId = baralho;
      if (!deckId) {
        const db: any = await getDb();
        const achar = async () =>
          (await db.decks.find({ selector: { user_id: userId } }).exec())
            .map((d: any) => d.toJSON())
            .find((d: any) => !d.isDeleted && d.name === assunto.trim())?.id;
        deckId = await achar();
        if (!deckId) {
          await createDeck(assunto, 'Criado a partir dos grifos');
          deckId = await achar();
        }
        setBaralho(deckId);
      }
      for (const s of [...restantes]) {
        await addCard(deckId, s.frente.trim(), s.verso.trim(), { topico: assunto });
        restantes = restantes.slice(1);
      }
      const todos = [...feitos, ...enviados];
      setFeitos(todos);
      try {
        localStorage.setItem(chave, JSON.stringify(todos));
      } catch { /* armazenamento cheio: a marca vale até fechar a página */ }
      setSugestoes([]);
      setAviso(`${total} cards criados.`);
    } catch {
      // Mantém na tela só o que ainda não foi salvo, para não duplicar
      setSugestoes(restantes);
      setAviso(`Salvei ${total - restantes.length} de ${total}. Tente criar os que sobraram.`);
    }
    setOcupado(false);
  };

  return (
    <div className="space-y-2">
      {!sugestoes.length && novos.length > 0 && (
        <Button type="button" variant="outline" size="sm" disabled={ocupado} onClick={() => void sugerir()}>
          <Sparkles aria-hidden="true" /> {ocupado ? 'Pensando...' : `Sugerir flashcards dos grifos (${novos.length})`}
        </Button>
      )}
      {aviso && <p role="status" className="text-sm text-muted-foreground">{aviso}</p>}
      {sugestoes.length > 0 && (
        <section className="space-y-3 rounded-lg border border-border p-3" aria-label="Flashcards sugeridos">
          <p className="text-xs text-muted-foreground">Gerado por IA: confira, edite ou desmarque antes de criar.</p>
          {sugestoes.map((s, i) => (
            <div key={i} className="flex gap-2">
              <input type="checkbox" checked={s.usar} onChange={(e) => mudar(i, { usar: e.target.checked })} aria-label={`Usar card ${i + 1}`} />
              <div className="flex-1 space-y-1">
                <textarea className={campo} rows={2} value={s.frente} onChange={(e) => mudar(i, { frente: e.target.value })} aria-label={`Frente ${i + 1}`} />
                <textarea className={campo} rows={2} value={s.verso} onChange={(e) => mudar(i, { verso: e.target.value })} aria-label={`Verso ${i + 1}`} />
              </div>
            </div>
          ))}
          <select className={campo} value={baralho} onChange={(e) => setBaralho(e.target.value)} aria-label="Baralho">
            <option value={NOVO}>Baralho "{assunto}" (cria se não existir)</option>
            {decks.filter((d) => d.user_id === userId && !d.isDeleted).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
          <div className="flex gap-2">
            <Button type="button" size="sm" disabled={ocupado || !sugestoes.some((s) => s.usar)} onClick={() => void criar()}>
              Criar {sugestoes.filter((s) => s.usar).length} cards
            </Button>
            <Button type="button" size="sm" variant="outline" disabled={ocupado} onClick={() => setSugestoes([])}>Cancelar</Button>
          </div>
        </section>
      )}
    </div>
  );
}
