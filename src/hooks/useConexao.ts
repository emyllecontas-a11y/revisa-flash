// src/hooks/useConexao.ts
//
// Diz se o aparelho está com internet agora. Só escuta os eventos do navegador
// ("online" / "offline"); não faz nenhuma requisição.
import { useEffect, useState } from "react";

function estaOnline(): boolean {
  return typeof navigator === "undefined" ? true : navigator.onLine !== false;
}

export function useConexao(): boolean {
  const [online, setOnline] = useState<boolean>(estaOnline);

  useEffect(() => {
    const aoVoltar = () => setOnline(true);
    const aoCair = () => setOnline(false);
    window.addEventListener("online", aoVoltar);
    window.addEventListener("offline", aoCair);
    // Se o estado mudou entre o primeiro render e este efeito.
    setOnline(estaOnline());
    return () => {
      window.removeEventListener("online", aoVoltar);
      window.removeEventListener("offline", aoCair);
    };
  }, []);

  return online;
}
