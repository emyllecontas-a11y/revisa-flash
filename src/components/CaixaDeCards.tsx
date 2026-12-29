// Aprovação em lote dos cards sugeridos. Nada vira flashcard sem você clicar.
import { useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useFlashcardContext } from '@/contexts/FlashcardContext';
import { EVENTO_CAIXA, gravarCaixa, lerCaixa, type CardNaCaixa } from '@/lib/caixaDeCards';
import { getDb } from '@/lib/db';
import { cardsDosErros, errosSemCard } from '@/services/cardsComIa';

const campo = 'w-full rounded-md border border-border bg-background px-2 py-1 text-sm';

export function CaixaDeCards({ userId }: { userId: string }) {
  const { createDeck, addCard } = useFlashcardContext();
  const [cards, setCards] = useState(() => lerCaixa(userId));
  const [fora, setFora] = useState<string[]>([]);
  const [erros, setErros] = useState(0);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState('');

  const contarErros = () => errosSemCard(userId).then((l) => setErros(l.length)).catch(() => {});
  useEffect(() => {
    const atualizar = () => setCards(lerCaixa(userId));
    atualizar();
    void contarErros();
    window.addEventListener(EVENTO_CAIXA, atualizar);
    return () => window.removeEventListener(EVENTO_CAIXA, atualizar);
  }, [userId]);

  const escolhidos = cards.filter((c) => !fora.includes(c.id));

  const executar = async (acao: () => Promise<string>) => {
    setOcupado(true);
    setAviso('');
    try {
      setAviso(await acao());
    } catch (e) {
      setAviso((e as Error).message);
    }
    setOcupado(false);
  };

  const gerar = () =>
    executar(async () => {
      const n = await cardsDosErros(userId);
      await contarErros();
      return `${n} cards sugeridos a partir dos seus erros.`;
    });

  const mudar = (id: string, m: Partial<CardNaCaixa>) => {
    const novos = cards.map((c) => (c.id === id ? { ...c, ...m } : c));
    setCards(novos);
    try {
      gravarCaixa(userId, novos);
    } catch { /* armazenamento cheio: a edição vale até fechar a página */ }
  };

  const criar = () =>
    executar(async () => {
      const db: any = await getDb();
      const baralhos = new Map<string, string>();
      const achar = async (nome: string): Promise<string | undefined> =>
        (await db.decks.find({ selector: { user_id: userId } }).exec())
          .map((d: any) => d.toJSON())
          .find((d: any) => !d.isDeleted && d.name === nome)?.id;
      let criados = 0;
      for (const c of escolhidos) {
        if (!c.frente.trim() || !c.verso.trim()) continue;
        const nome = c.assunto.trim();
        let deck = baralhos.get(nome) ?? (await achar(nome));
        if (!deck) {
          await createDeck(nome, 'Criado pela caixa de entrada');
          deck = await achar(nome);
        }
        baralhos.set(nome, deck!);
        await addCard(deck!, c.frente.trim(), c.verso.trim(), { topico: nome });
        // Sai da caixa um a um, para não duplicar se algo falhar no meio
        gravarCaixa(userId, lerCaixa(userId).filter((x) => x.id !== c.id));
        criados++;
      }
      return `${criados} flashcards criados.`;
    });

  const descartar = () => {
    gravarCaixa(userId, cards.filter((c) => fora.includes(c.id)));
    setAviso('');
  };

  return (
    <section className="mb-6 space-y-3 rounded-xl border border-border p-4" aria-label="Caixa de entrada de cards">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">Caixa de entrada ({cards.length})</h2>
        {erros > 0 && (
          <Button type="button" size="sm" variant="outline" disabled={ocupado} onClick={() => void gerar()}>
            <Sparkles aria-hidden="true" /> {ocupado ? 'Aguarde...' : `Criar cards dos meus erros (${erros})`}
          </Button>
        )}
      </div>
      {!cards.length && <p className="text-xs text-muted-foreground">No PDF, selecione um trecho e toque em "Virar card". Ele aparece aqui.</p>}
      {aviso && <p role="status" className="text-sm text-muted-foreground">{aviso}</p>}
      {cards.length > 0 && (
        <>
          <p className="text-xs text-muted-foreground">Gerado por IA: confira antes de criar. Cada card vai para o baralho do assunto.</p>
          <ul className="max-h-96 space-y-3 overflow-y-auto">
            {cards.map((c) => (
              <li key={c.id} className="flex gap-2">
                <input type="checkbox" checked={!fora.includes(c.id)} aria-label="Usar este card"
                  onChange={(e) => setFora((f) => (e.target.checked ? f.filter((x) => x !== c.id) : [...f, c.id]))} />
                <div className="flex-1 space-y-1">
                  <span className="text-[11px] text-muted-foreground">{c.origem} · {c.assunto}</span>
                  <textarea className={campo} rows={2} value={c.frente} onChange={(e) => mudar(c.id, { frente: e.target.value })} aria-label="Frente" />
                  <textarea className={campo} rows={2} value={c.verso} onChange={(e) => mudar(c.id, { verso: e.target.value })} aria-label="Verso" />
                </div>
              </li>
            ))}
          </ul>
          <div className="flex gap-2">
            <Button type="button" size="sm" disabled={ocupado || !escolhidos.length} onClick={() => void criar()}>Criar {escolhidos.length} cards</Button>
            <Button type="button" size="sm" variant="outline" disabled={ocupado || !escolhidos.length} onClick={descartar}>Descartar marcados</Button>
          </div>
        </>
      )}
    </section>
  );
}
