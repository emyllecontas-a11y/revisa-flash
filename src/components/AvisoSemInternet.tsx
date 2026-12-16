// src/components/AvisoSemInternet.tsx
//
// Aviso simples de "sem internet". Só aparece quando o aparelho está offline e
// some sozinho quando a conexão volta. Não bloqueia nada: quem usa este aviso
// continua na mesma tela, na mesma questão.
import { WifiOff } from "lucide-react";
import { useConexao } from "@/hooks/useConexao";

interface Props {
  /** Texto do aviso. Há um padrão. */
  mensagem?: string;
  className?: string;
}

export const MENSAGEM_SEM_INTERNET =
  "Você está sem internet por enquanto. Seu progresso está guardado neste aparelho e vamos continuar de onde você parou.";

export function AvisoSemInternet({ mensagem = MENSAGEM_SEM_INTERNET, className = "" }: Props) {
  const online = useConexao();
  if (online) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className={[
        "flex items-start gap-2 rounded-xl border border-warning/40 bg-warning/10 px-3 py-2 text-xs font-medium text-foreground/80",
        className,
      ].join(" ")}
    >
      <WifiOff className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" />
      <span>{mensagem}</span>
    </div>
  );
}
