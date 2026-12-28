export type TipoAdmin = 'provedor' | 'modelo';

export type AcaoIaAdmin = 
  | 'estado' 
  | 'salvar_chave' 
  | 'apagar_chave' 
  | 'confirmar_sem_cobranca' 
  | 'ativar' 
  | 'desativar' 
  | 'salvar_rotas' 
  | 'testar' 
  | 'desbloquear';

export async function chamarAdmin(acao: AcaoIaAdmin, corpo: any, getToken: () => Promise<string | null>) {
  const token = await getToken();
  if (!token) throw new Error("Não autenticado");

  const response = await fetch('/api/ia-admin', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify({ acao, ...corpo })
  });

  if (response.status === 401) throw new Error("Sessão expirada");
  if (response.status === 403) throw new Error("Acesso negado: Requer privilégios de administrador");
  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.error || `Erro ao executar ${acao}: ${response.statusText}`);
  }

  return await response.json();
}

export const buscarEstado = (getToken: () => Promise<string | null>) => chamarAdmin('estado', {}, getToken);
export const salvarChave = (provedor: string, chave: string, getToken: () => Promise<string | null>) => chamarAdmin('salvar_chave', { provedor, chave }, getToken);
export const apagarChave = (provedor: string, getToken: () => Promise<string | null>) => chamarAdmin('apagar_chave', { provedor }, getToken);
export const confirmarSemCobranca = (provedor: string, getToken: () => Promise<string | null>) => chamarAdmin('confirmar_sem_cobranca', { provedor }, getToken);
export const ativar = (tipo: TipoAdmin, id: string, getToken: () => Promise<string | null>) => chamarAdmin('ativar', { tipo, id }, getToken);
export const desativar = (tipo: TipoAdmin, id: string, getToken: () => Promise<string | null>) => chamarAdmin('desativar', { tipo, id }, getToken);
export const salvarRotas = (rotas: any, getToken: () => Promise<string | null>) => chamarAdmin('salvar_rotas', { rotas }, getToken);
export const testar = (provedor: string, modelo: string, getToken: () => Promise<string | null>) => chamarAdmin('testar', { provedor, modelo }, getToken);
export const desbloquear = (provedor: string, getToken: () => Promise<string | null>) => chamarAdmin('desbloquear', { provedor }, getToken);
