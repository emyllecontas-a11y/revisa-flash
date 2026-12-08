// src/components/banco/useContagemBanco.ts
//
// Pergunta ao servidor (banco_contar_v2) quantas questões passam no filtro.
// Espera um instante depois de cada mudança (para não consultar a cada clique),
// descarta respostas antigas e mantém o número anterior na tela enquanto carrega.
import { useEffect, useState } from "react";
import {
  buscarContagemBanco,
  type ContagemBanco,
  type FiltrosBancoV2,
} from "@/services/bancoQuestoesRemoto";

export function useContagemBanco(filtros: FiltrosBancoV2, tentarDeNovo = 0) {
  const [contagem, setContagem] = useState<ContagemBanco | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);

  // Texto estável do filtro: só consulta de novo quando o conteúdo muda de verdade.
  const chave = JSON.stringify(filtros);

  useEffect(() => {
    let cancelado = false;
    setCarregando(true);
    const espera = setTimeout(() => {
      buscarContagemBanco(JSON.parse(chave) as FiltrosBancoV2).then((res) => {
        if (cancelado) return; // resposta antiga: o filtro já mudou
        if (res.success) {
          setContagem(res.data);
          setErro(null);
        } else {
          setErro(res.error);
        }
        setCarregando(false);
      });
    }, 250);
    return () => {
      cancelado = true;
      clearTimeout(espera);
    };
  }, [chave, tentarDeNovo]);

  return { contagem, carregando, erro };
}
