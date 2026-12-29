// Chave "Sugerir cards com IA". Só vale junto com "Conectar minhas anotações com IA".
import { useEffect, useState } from 'react';
import { Switch } from '@/components/ui/switch';
import { EVENTO_ACEITE_CARDS, gravarAceiteCards, lerAceiteCards } from '@/services/integracoes/consentimentoCards';

export function useAceiteCards(userId: string) {
  const [ligada, setLigada] = useState(() => lerAceiteCards(userId));
  useEffect(() => {
    const reler = () => setLigada(lerAceiteCards(userId));
    reler();
    window.addEventListener(EVENTO_ACEITE_CARDS, reler);
    window.addEventListener('storage', reler);
    return () => {
      window.removeEventListener(EVENTO_ACEITE_CARDS, reler);
      window.removeEventListener('storage', reler);
    };
  }, [userId]);
  return ligada;
}

export function ConsentimentoCards({ userId }: { userId: string }) {
  const ligada = useAceiteCards(userId);
  return (
    <div className="mt-4 space-y-2 border-t border-border/40 pt-4 text-xs">
      <div className="flex items-center justify-between gap-3">
        <label htmlFor="ia-cards" className="font-medium text-foreground">
          Sugerir cards com IA
        </label>
        <Switch id="ia-cards" checked={ligada} onCheckedChange={(v: boolean) => gravarAceiteCards(userId, v)} />
      </div>
      <p className="text-muted-foreground">
        Só quando você clicar, envia à Cloudflare o começo da anotação (até 1.500 caracteres), o conceito e o começo das
        perguntas de até 10 cards do mesmo sub-baralho. Não inclua dados de pacientes nem dados pessoais. Precisa também da
        chave “Conectar minhas anotações com IA”.
      </p>
    </div>
  );
}
