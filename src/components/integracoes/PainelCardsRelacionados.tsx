// Seções "Cards" e "Erros" da ficha, do assunto e do conceito. Só leitura. Só no computador.
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useFlashcardContext } from '@/contexts/FlashcardContext';
import { useRecursosDesktop } from '@/hooks/useRecursosDesktop';
import { useVinculosExternos } from '@/hooks/useVinculosExternos';
import {
  cardsRelacionados, errosRelacionados, escopoDaNota, escopoDoAssunto, escopoDoConceito, idDaDisciplina,
} from '@/lib/integracoes/cardsRelacionados';
import type { Assunto } from '@/lib/notas/reconhecerAssuntos';
import { textoSimples } from '@/lib/textoHtml';
import type { StudyNote } from '@/services/notas/tipos';

export type AlvoDoPainel =
  | { tipo: 'assunto'; assuntoTipo: Assunto['tipo']; id: string }
  | { tipo: 'conceito'; nomes: string[] }
  | { tipo: 'nota'; conceitos: string[] };

interface Props {
  userId: string;
  alvo: AlvoDoPainel;
  /** Anotações da tela (na ficha, só ela). */
  notas: StudyNote[];
}

const INICIAIS = 5;

function Secao({ titulo, itens, vazio, rodape }: { titulo: string; itens: ReactNode[] | null; vazio: string; rodape?: ReactNode }) {
  const [todos, setTodos] = useState(false);
  return (
    <section className="rf-card p-5" aria-label={titulo}>
      <h2 className="font-display text-base font-semibold text-foreground">
        {titulo}
        {itens && <span className="ml-2 text-sm font-normal tabular-nums text-foreground/50">({itens.length})</span>}
      </h2>
      {!itens ? (
        <p role="status" className="mt-2 text-xs text-foreground/55">Carregando...</p>
      ) : itens.length === 0 ? (
        <p className="mt-2 text-xs leading-relaxed text-foreground/55">{vazio}</p>
      ) : (
        <>
          <ul className="mt-3 space-y-1.5">{todos ? itens : itens.slice(0, INICIAIS)}</ul>
          {!todos && itens.length > INICIAIS && (
            <button type="button" onClick={() => setTodos(true)} className="mt-2 text-xs font-semibold text-primary">
              Ver todos ({itens.length})
            </button>
          )}
        </>
      )}
      {rodape}
    </section>
  );
}

function Item({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <li>
      <details className="rounded-lg border border-border/70 px-3 py-2 text-xs">
        <summary className="cursor-pointer break-words font-medium text-foreground">{titulo}</summary>
        <div className="mt-2 space-y-1 whitespace-pre-wrap break-words text-foreground/70">{children}</div>
      </details>
    </li>
  );
}

const resumo = (texto: string) => {
  const limpo = textoSimples(texto).replace(/\s+/g, ' ').trim();
  if (!limpo) return '(sem texto)';
  return limpo.length > 90 ? `${limpo.slice(0, 89)}…` : limpo;
};

function Conteudo({ userId, alvo, notas }: Props) {
  const dados = useVinculosExternos(userId);
  const { getAllFlashcards, decks, getDeckMeta } = useFlashcardContext();
  const sufixo = alvo.tipo === 'conceito' ? 'conceito' : 'assunto';

  if (dados.erro) {
    return <p role="alert" className="rf-card p-5 text-xs text-destructive">Não consegui ler os cards e erros.</p>;
  }

  const escopo =
    alvo.tipo === 'assunto'
      ? escopoDoAssunto(dados.dicionario, alvo.assuntoTipo, alvo.id)
      : alvo.tipo === 'conceito'
        ? escopoDoConceito(alvo.nomes)
        : notas.flatMap((n) => escopoDaNota(n, dados.dicionario, alvo.conceitos));
  const pedido = {
    userId,
    escopo,
    notas,
    refs: dados.refs,
    disciplinaInteira: alvo.tipo === 'assunto' && alvo.assuntoTipo === 'disciplina' ? alvo.id : null,
    respeitarRecusas: alvo.tipo === 'nota',
  };
  const cards = cardsRelacionados({
    ...pedido,
    cards: getAllFlashcards(),
    disciplinaDoBaralho: (deckId) => idDaDisciplina(getDeckMeta(deckId).disciplina, dados.dicionario),
  });
  const erros = errosRelacionados({ ...pedido, erros: dados.erros });
  const nomeDoBaralho = (deckId: string) => decks.find((d) => d.id === deckId)?.name;

  return (
    <>
      <Secao
        titulo={alvo.tipo === 'nota' ? 'Cards deste conceito' : `Cards deste ${sufixo}`}
        vazio="Nenhum card aqui ainda. Aparecem os cards cujo sub-baralho tem o nome do assunto e os que você ligar a uma anotação."
        itens={
          dados.carregando
            ? null
            : cards.map((c) => (
                <Item key={c.id} titulo={resumo(c.front)}>
                  <p>{textoSimples(c.back) || '(sem texto)'}</p>
                  {nomeDoBaralho(c.deck_id) && <p className="text-foreground/50">Baralho: {nomeDoBaralho(c.deck_id)}</p>}
                </Item>
              ))
        }
      />
      <Secao
        titulo={`Erros deste ${sufixo}`}
        vazio="Nenhum erro do caderno neste assunto."
        itens={
          dados.carregando
            ? null
            : erros.map((e) => (
                <Item key={e.id} titulo={resumo(e.question)}>
                  <p>{textoSimples(e.question)}</p>
                  <p>Sua resposta: {textoSimples(e.yourAnswer) || 'não informada'}</p>
                  <p>Resposta correta: {textoSimples(e.correctAnswer)}</p>
                  {e.comment && <p>Minha anotação: {e.comment}</p>}
                </Item>
              ))
        }
        rodape={
          <Link to="/erros" className="mt-3 inline-block text-xs font-semibold text-primary hover:underline">
            Abrir o Caderno de Erros
          </Link>
        }
      />
    </>
  );
}

export function PainelCardsRelacionados(props: Props) {
  const desktop = useRecursosDesktop();
  return desktop ? <Conteudo {...props} /> : null;
}
