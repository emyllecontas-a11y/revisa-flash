// Junta a fala seguida em uma anotação só. Cada trecho é gravado na hora; o que muda é onde.
import { formatarDitado } from '@/lib/ditadoVoz';
import { marcadorFalado } from '@/lib/notas/marcadores';

/** Silêncio que encerra a anotação. */
export const PAUSA_DO_BLOCO_MS = 6000;
/** Tamanho em que uma anotação nova começa. */
export const MAXIMO_DO_BLOCO = 1400;

interface Gravacao {
  criar(bruto: string): Promise<string>;
  /** Falso quando a anotação não existe mais. */
  acrescentar(id: string, bruto: string): Promise<boolean>;
  encerrar(id: string): void;
}

export function criarBlocoDeFala(gravar: Gravacao, ms = PAUSA_DO_BLOCO_MS) {
  let id: string | null = null;
  let tamanho = 0;
  let falando = false;
  let relogio: ReturnType<typeof setTimeout> | undefined;
  let fila: Promise<unknown> = Promise.resolve();

  /** Um passo por vez, para a ordem da fala ser mantida. */
  const naFila = <T>(passo: () => Promise<T>) => {
    const feito = fila.then(passo);
    fila = feito.catch(() => {});
    return feito;
  };
  const concluir = () => {
    if (id) gravar.encerrar(id);
    id = null;
    tamanho = 0;
  };
  const fechar = () => {
    clearTimeout(relogio);
    return naFila(async () => concluir());
  };
  const rearmar = () => {
    clearTimeout(relogio);
    if (!falando) relogio = setTimeout(() => void fechar(), ms);
  };

  return {
    falar(bruto: string) {
      return naFila(async () => {
        const novoMarcador = marcadorFalado(formatarDitado(bruto).trim());
        if (novoMarcador || tamanho + bruto.length > MAXIMO_DO_BLOCO) concluir();
        if (id && (await gravar.acrescentar(id, bruto))) {
          tamanho += bruto.length + 1;
        } else {
          id = await gravar.criar(bruto);
          tamanho = bruto.length;
        }
        rearmar();
      });
    },
    /** `parcial` preenchido = ainda está falando, então não encerra. */
    atividade(parcial: string) {
      falando = !!parcial;
      rearmar();
    },
    fechar() {
      falando = false;
      return fechar();
    },
  };
}
