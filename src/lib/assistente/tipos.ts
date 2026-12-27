export type Intencao =
  | 'resumo'
  | 'tarefas_hoje'
  | 'revisar'
  | 'estudar'
  | 'abrir_tela'
  | 'atrasados'
  | 'ajuda'
  | 'cancelar'
  | 'desconhecida';

export interface Opcao {
  id: string;
  rotulo: string;
  caminho: string;
}
