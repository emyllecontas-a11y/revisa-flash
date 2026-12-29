// "Isso tem relação com aquela nota": cada ligação só é gravada no clique em "Ligar".
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { useConexoes } from '@/components/cerebro/conexoes/useConexoes';
import { extrairTituloNota } from '@/lib/notas/zettelkasten';
import type { TipoRelacao } from '@/lib/zettel/tipos';
import { candidatasParaLigar, montarLigacao, TIPOS_DE_LIGACAO, type Candidata } from '@/services/assistente/ligacaoPorVoz';
import { ehFicha } from '@/services/zettel/analisar';
import { desfazerDecisao, gravarDecisao } from '@/services/zettel/repositorio';

interface Props {
  userId: string;
  conceito: string | null;
  notaAberta: string | null;
  onDescartar: () => void;
}

const CAMPO = 'w-full rounded-md border border-border bg-background p-2 text-sm text-foreground';

export function ConfirmacaoLigacao({ userId, conceito, notaAberta, onDescartar }: Props) {
  const dados = useConexoes(userId);
  const [origemId, setOrigemId] = useState(notaAberta ?? '');
  const [termo, setTermo] = useState(conceito ?? '');
  const [tipos, setTipos] = useState<Record<string, TipoRelacao>>({});
  const [feitas, setFeitas] = useState<{ id: string; titulo: string }[]>([]);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');

  if (dados.erro) return <p role="alert" className="text-sm text-destructive">Não consegui ler suas anotações.</p>;
  if (dados.carregando) return <p role="status" className="text-sm text-muted-foreground">Procurando notas...</p>;

  const fichas = dados.notas.filter((n) => n.user_id === userId && ehFicha(n));
  const recentes = [...fichas].sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 8);
  const aberta = fichas.find((n) => n.id === origemId);
  if (aberta && !recentes.includes(aberta)) recentes.unshift(aberta);
  const candidatas = candidatasParaLigar({
    origemId, termo, fichas, analises: dados.analises, links: dados.links, hashes: dados.hashes,
  });

  const executar = async (acao: () => Promise<void>) => {
    setOcupado(true);
    setErro('');
    try {
      await acao();
    } catch {
      setErro('Não foi possível salvar. Tente de novo.');
    } finally {
      setOcupado(false);
    }
  };

  const ligar = (candidata: Candidata, tipo: TipoRelacao) =>
    executar(async () => {
      const link = montarLigacao(userId, origemId, candidata, tipo);
      const id = await gravarDecisao(userId, {
        link,
        estado: 'aceita',
        hashA: dados.hashes.get(link.nota_a) ?? '',
        hashB: dados.hashes.get(link.nota_b) ?? '',
      });
      setFeitas((atuais) => [...atuais, { id, titulo: candidata.titulo }]);
    });

  return (
    <div className="space-y-2 text-sm text-foreground">
      <p className="font-semibold">Ligar notas?</p>
      <select aria-label="Nota atual" className={CAMPO} value={origemId} onChange={(e) => setOrigemId(e.target.value)}>
        <option value="">Escolha a nota atual</option>
        {recentes.map((n) => <option key={n.id} value={n.id}>{extrairTituloNota(n.texto, n.id)}</option>)}
      </select>
      <input aria-label="Procurar por assunto" className={CAMPO} placeholder="Procurar por assunto (opcional)" value={termo} onChange={(e) => setTermo(e.target.value)} />

      {origemId && !candidatas.length && <p>Não achei outra nota para ligar. Tente escrever o assunto.</p>}
      <ul className="space-y-2">
        {candidatas.map((c) => {
          const tipo = tipos[c.id] ?? c.sugestao?.tipo ?? 'mesmo_conceito';
          return (
            <li key={c.id} className="space-y-1 rounded-md border border-border p-2">
              <p className="truncate font-medium">{c.titulo}</p>
              <div className="flex gap-2">
                <select aria-label={`Tipo de ligação com ${c.titulo}`} className={CAMPO} value={tipo} onChange={(e) => setTipos({ ...tipos, [c.id]: e.target.value as TipoRelacao })}>
                  {TIPOS_DE_LIGACAO.map(([valor, rotulo]) => (
                    <option key={valor} value={valor}>
                      {c.sugestao?.tipo === valor ? `${c.sugestao.rotulo} (sugerido)` : rotulo}
                    </option>
                  ))}
                </select>
                <Button type="button" size="sm" disabled={ocupado} onClick={() => void ligar(c, tipo)}>
                  Ligar
                </Button>
              </div>
            </li>
          );
        })}
      </ul>

      {feitas.map((f) => (
        <div key={f.id} className="flex items-center justify-between gap-2" role="status">
          <span className="min-w-0 truncate">Ligada: {f.titulo}</span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={ocupado}
            onClick={() =>
              void executar(async () => {
                await desfazerDecisao(userId, f.id);
                setFeitas((atuais) => atuais.filter((x) => x.id !== f.id));
              })
            }
          >
            Desfazer
          </Button>
        </div>
      ))}
      {erro && <p role="alert" className="text-destructive">{erro}</p>}
      <Button type="button" size="sm" variant="ghost" onClick={onDescartar}>
        {feitas.length ? 'Fechar' : 'Descartar'}
      </Button>
    </div>
  );
}
