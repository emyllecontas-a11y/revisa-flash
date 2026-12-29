// Questões ligadas a esta anotação. "Desfazer" remove só a ligação.
import { useEffect, useState } from "react";
import { ListChecks } from "lucide-react";
import { QuestaoDetalheModal } from "@/components/QuestaoDetalheModal";
import { Button } from "@/components/ui/button";
import { ligacoesDeQuestao } from "@/lib/integracoes/questoesDaNota";
import type { RefSalva } from "@/lib/integracoes/tipos";
import { buscarQuestaoLigada } from "@/services/integracoes/questaoLigada";
import { desfazerRef, observarRefs } from "@/services/integracoes/refsRepositorio";
import type { QuestaoCompleta } from "@/services/questaoLocalService";

const resumo = (html: string) =>
  html
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();

export function QuestoesDaNota({ userId, notaId }: { userId: string; notaId: string }) {
  const [refs, setRefs] = useState<RefSalva[] | null>(null);
  const [questoes, setQuestoes] = useState<Record<string, QuestaoCompleta | null>>({});
  const [aberta, setAberta] = useState<QuestaoCompleta | null>(null);
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    let vivo = true;
    let parar: (() => void) | undefined;
    observarRefs(userId, (r) => vivo && setRefs(r))
      .then((p) => (vivo ? (parar = p) : p()))
      .catch(() => vivo && setErro("Não consegui ler suas ligações."));
    return () => {
      vivo = false;
      parar?.();
    };
  }, [userId]);

  const ligacoes = refs ? ligacoesDeQuestao(userId, notaId, refs) : [];
  const ids = ligacoes.map((l) => l.ref_id).join("|");

  useEffect(() => {
    let vivo = true;
    for (const id of ids ? ids.split("|") : []) {
      buscarQuestaoLigada(id)
        .catch(() => null)
        .then((q) => vivo && setQuestoes((atuais) => ({ ...atuais, [id]: q })));
    }
    return () => {
      vivo = false;
    };
  }, [ids]);

  const desfazer = async (refId: string) => {
    setOcupado(true);
    setErro("");
    try {
      await desfazerRef(userId, refId);
    } catch {
      setErro("Não foi possível desfazer. Tente de novo.");
    } finally {
      setOcupado(false);
    }
  };

  return (
    <section
      aria-label="Questões ligadas"
      className="space-y-2 rounded-xl border border-border bg-surface p-3 text-sm"
    >
      <h2 className="font-semibold">
        <ListChecks aria-hidden="true" className="mr-2 inline h-4 w-4 text-primary" />
        Questões ligadas
      </h2>
      {!refs && !erro && (
        <p role="status" className="text-muted-foreground">
          Procurando questões...
        </p>
      )}
      {refs && !ligacoes.length && (
        <p className="text-muted-foreground">
          Nenhuma ainda. Para ligar, abra uma questão numa lista ou num simulado e use "Notas
          relacionadas".
        </p>
      )}
      <ul className="space-y-1">
        {ligacoes.map((l) => {
          const q = questoes[l.ref_id];
          return (
            <li key={l.id} className="flex items-center gap-2">
              {q ? (
                <button
                  type="button"
                  onClick={() => setAberta(q)}
                  className="min-w-0 flex-1 truncate rounded px-1 py-1 text-left hover:text-primary"
                >
                  {resumo(q.enunciado) || "Questão sem enunciado"}
                </button>
              ) : (
                <span className="min-w-0 flex-1 px-1 text-muted-foreground">
                  {q === null ? "Questão não encontrada neste aparelho" : "Abrindo..."}
                </span>
              )}
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={ocupado}
                onClick={() => void desfazer(l.id)}
              >
                Desfazer
              </Button>
            </li>
          );
        })}
      </ul>
      {erro && (
        <p role="alert" className="text-destructive">
          {erro}
        </p>
      )}
      {aberta && (
        <QuestaoDetalheModal
          titulo={aberta.area || "Questão ligada"}
          questao={aberta}
          revelarDeInicio={false}
          onClose={() => setAberta(null)}
        />
      )}
    </section>
  );
}
