// Ficha: "Criar card desta nota" (manual) e os cards e erros relacionados.
// Nada é gravado aqui; o card só existe depois de salvar no formulário que já existe.
import { useState } from 'react';
import { Layers } from 'lucide-react';
import { CriarFlashcardAulaModal } from '@/components/CriarFlashcardAulaModal';
import { useConexoes } from '@/components/cerebro/conexoes/useConexoes';
import { Button } from '@/components/ui/button';
import { useRecursosDesktop } from '@/hooks/useRecursosDesktop';
import { rascunhoDoCard, subBaralhoDaNota } from '@/lib/integracoes/cardsRelacionados';
import { conceitosDaFicha } from '@/lib/zettel/analise';
import type { StudyNote } from '@/services/notas/tipos';
import { PainelCardsRelacionados } from './PainelCardsRelacionados';
import { SugestoesDeCards } from './SugestoesDeCards';

interface Props {
  userId: string;
  nota: StudyNote;
  /** O que está escrito na tela agora, mesmo antes de salvar. */
  texto: string;
}

function Conteudo({ userId, nota, texto }: Props) {
  const dados = useConexoes(userId);
  const [aberto, setAberto] = useState(false);
  const conceitos = conceitosDaFicha(nota.id, dados.analises, dados.links, dados.hashes).map((c) => c.nomeOriginal);
  const rascunho = rascunhoDoCard(texto, conceitos[0]);
  const disciplina = dados.dicionario.find(
    (a) => a.tipo === 'disciplina' && nota.vinculos.some((v) => !v.sugestao && v.alvo_id === a.id),
  )?.nome;

  return (
    <>
      <Button type="button" className="w-full" disabled={dados.carregando || !texto.trim()} onClick={() => setAberto(true)}>
        <Layers aria-hidden="true" /> Criar card desta nota
      </Button>
      {aberto && (
        <CriarFlashcardAulaModal
          open
          onClose={() => setAberto(false)}
          aulaDisciplina={disciplina}
          frenteInicial={rascunho.frente}
          versoInicial={rascunho.verso}
          topicoInicial={subBaralhoDaNota(nota, dados.dicionario)}
        />
      )}
      {!dados.carregando && (
        <SugestoesDeCards
          userId={userId}
          nota={nota}
          textoNaoSalvo={texto !== nota.texto}
          conceito={conceitos[0] ?? ''}
          subBaralho={subBaralhoDaNota(nota, dados.dicionario)}
          disciplina={disciplina}
        />
      )}
      <PainelCardsRelacionados userId={userId} alvo={{ tipo: 'nota', conceitos }} notas={[nota]} />
    </>
  );
}

export function CardsDaFicha(props: Props) {
  const desktop = useRecursosDesktop();
  return desktop ? <Conteudo {...props} /> : null;
}
