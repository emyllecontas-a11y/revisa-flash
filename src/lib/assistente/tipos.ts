export type Intencao =
  | 'anotar'
  | 'resumo'
  | 'tarefas_hoje'
  | 'revisar'
  | 'estudar'
  | 'abrir_tela'
  | 'atrasados'
  | 'reorganizar'
  | 'desfazer_reorganizacao'
  | 'ajuda'
  | 'cancelar'
  | 'desconhecida';

export interface Opcao {
  id: string;
  rotulo: string;
  caminho: string;
}
