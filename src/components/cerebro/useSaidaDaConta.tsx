import { useRef, useState } from 'react';
import { DialogoSair } from './DialogoSair';
import { prepararSaidaDasNotas } from '@/services/notas/prepararSaida';

export function useSaidaDaConta() {
  const [quantidade, setQuantidade] = useState(0);
  const resolver = useRef<(sair: boolean) => void>(() => {});
  const responder = (sair: boolean) => {
    setQuantidade(0);
    resolver.current(sair);
  };
  const prepararSaida = (userId?: string) =>
    userId
      ? prepararSaidaDasNotas(userId, (n) => new Promise((r) => { resolver.current = r; setQuantidade(n); }))
      : Promise.resolve(true);
  const dialogoSaida = (
    <DialogoSair aberto={quantidade > 0} quantidade={quantidade} onCancelar={() => responder(false)} onSair={() => responder(true)} />
  );
  return { prepararSaida, dialogoSaida };
}
