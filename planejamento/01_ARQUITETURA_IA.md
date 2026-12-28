# 01 — Arquitetura Multiprovedor de IA (Revisa Flash / Una Vox)

Instruções para a IA que vai implementar. Base analisada: commit `20a0acc`. Informações dos provedores consultadas em **28/12/2026**: elas mudam, então reconfira antes de codificar.

**Nada deve ser implementado sem autorização da dona do projeto, fase por fase (seção 15).**

## Resumo em português simples

- O app continua chamando as mesmas três funções. Por trás delas passa a existir um "porteiro" único, que escolhe o provedor, troca quando um falha e conta o uso.
- O porteiro só usa o que estiver comprovadamente gratuito. Na dúvida, para e avisa.
- As chaves ficam só no servidor.
- Os planos gratuitos são pequenos. Quatro provedores dão reserva, não uso ilimitado.

---

## 0. Regras obrigatórias

1. **Nunca usar modelo ou plano pago.** Sem alternativa gratuita, interromper e informar.
2. **Falhar fechado:** se não der para confirmar que a chamada é gratuita (configuração ou contadores ilegíveis), não chamar.
3. Nenhuma chave de IA com prefixo `VITE_`, no navegador, em log ou em resposta de API.
4. Não instalar dependências. Usar `fetch` e `node:crypto`; para o Supabase, o `@supabase/supabase-js` já instalado.
5. Não mexer em `db.ts`, sincronização ou FSRS.
6. Não registrar o conteúdo de perguntas, anotações ou respostas.
7. Seguir o `AGENTS.md`: não reescrever histórico (Lovable); gravar em UTF-8 sem BOM, LF, sem usar PowerShell para escrever arquivos.
8. Tela nova: visual pelo Lovable, somente computador.
9. Entregar arquivos completos, em partes pequenas, explicando em português simples. Se entregar `.zip`, dar o `Expand-Archive` com o caminho real (projeto em `C:\Users\vande\revisa-flash`).

## 1. Situação atual

| Função | Provedor e modelo | Fallback | Limite por usuário/min | Entrada máxima |
|---|---|---|---|---|
| `api/entender.ts` | Cloudflare `@cf/google/gemma-4-26b-a4b-it` | nenhum | 8 | 300 caracteres |
| `api/perguntar.ts` | idem | nenhum | 8 | 1.000 (pergunta) + 8.000 (anotações) |
| `api/pontuar.ts` | Gemini `gemini-3.1-flash-lite`, depois `gemini-2.5-flash-lite` | só em 404 | 30 | 4.000 caracteres |

Pontos que a implementação precisa resolver:

- Verificação do Clerk e limitador estão **copiados** nos três arquivos.
- O limitador é em memória, por instância. Não serve para controlar cota.
- Os três avisos ao usuário citam um provedor específico (`AvisoPontuacao.tsx`, `PainelPerguntarIa.tsx`, mensagens de `perguntarIa.ts` e `entenderComIA.ts`). Com fallback, o texto pode ir para outro provedor (seção 11).
- `GEMINI_MODEL` permite apontar para qualquer modelo, inclusive pago. Deixar de ler essa variável.
- `tsconfig.json` não inclui `api/`, então essas funções não passam pela verificação de tipos.
- `public/sw.js` aplica **cache-first** a GETs do próprio site que não sejam documento. Um `GET /api/...` ficaria preso no cache.
- `package.json` tem `"type": "module"`: nas funções da Vercel, imports relativos precisam da extensão `.js`.

## 2. Planos gratuitos (conferir antes de implementar)

| Provedor | Limite gratuito conhecido | Escopo | Risco de cobrança |
|---|---|---|---|
| Cloudflare Workers AI | 10.000 neurons/dia, zera às 00:00 UTC | conta | No Workers Paid o excedente é cobrado ($0,011 por 1.000) |
| Gemini API | Só modelos marcados "Free of charge"; RPM/TPM/RPD aparecem no AI Studio | **projeto** (não por chave) | Projeto com faturamento ligado cobra desde o primeiro token |
| OpenRouter (`:free`) | 20 req/min; 50 req/dia, ou 1.000 com pelo menos 10 créditos já comprados | **conta** | Modelos sem `:free` consomem créditos |
| Groq | 10 req/min, 100 req/dia, 8 mil tokens/min, 200 mil/dia por modelo | organização | Plano Developer cobra |

Observações:

- **Groq:** os números vêm de fontes de terceiros que dizem ter lido a documentação em dezembro/2026, após um corte em meados do mês (antes: 30/min e 1.000/dia). A página oficial que consegui abrir mostrava só o plano Developer. **Confirmar em console.groq.com/settings/limits.**
- **Gemini:** as páginas de descontinuação retornadas divergem sobre o `gemini-2.5-flash-lite` (encerramento em 16/10/2026 ou acesso restrito sem data). Só usar se `models.list` e a chave do projeto confirmarem. O `gemini-3.1-flash-lite` tem encerramento listado para **07/05/2027**; guardar essa data em `encerra_em` e prever o `gemini-3.5-flash-lite`.
- Várias chaves da mesma conta ou projeto **não** aumentam a cota. Não implementar rodízio de chaves nem de contas.

### Capacidade estimada da Cloudflare

Cálculo a partir do preço do Gemma 4 26B ($0,10 por milhão de tokens de entrada e $0,30 de saída), assumindo cerca de 4 caracteres por token:

| Uso | Tokens (entrada / saída) | Neurons | Chamadas/dia se fosse o único uso |
|---|---|---|---|
| `perguntar`, pior caso | 2.300 / 1.500 | ~62 | ~160 |
| `perguntar`, resposta média | 2.300 / 500 | ~35 | ~285 |
| `entender` | 300 / 100 | ~5 | ~1.800 |

A cota é de **todos os usuários somados**.

## 3. Arquitetura

```
Navegador ──POST + token Clerk──► api/{pontuar,entender,perguntar}
                                        │ autentica, valida, monta mensagens
                                        ▼
                             api/_lib/ia/executar.ts
                                        │
             rotas da funcionalidade → política gratuita → reserva de cota
                                        │
                      adaptador (Cloudflare | Gemini | OpenRouter | Groq)
                                        │ erro → classificar → próxima rota
                                        ▼
                    registra uso → devolve no formato atual do app
```

Decisões:

- As três rotas mantêm URL, corpo de entrada e formato `{ texto }` / `{ erro }`.
- Instruções (prompts) e validação de entrada continuam definidas no servidor. O cliente nunca envia modelo, provedor ou prompt de sistema.
- Um único endpoint administrativo, para economizar funções da Vercel (no plano Hobby há teto de funções por deploy; confirmar o valor atual).
- Pastas com `_` dentro de `api/` não viram funções. Testes ficam lá dentro.

## 4. Arquivos

### Criar

| Arquivo | Conteúdo |
|---|---|
| `api/_lib/auth.ts` | Verificação Clerk (mover a existente sem mudar o comportamento) |
| `api/_lib/limiteUsuario.ts` | Limite por minuto |
| `api/_lib/ia/tipos.ts` | Tipos comuns |
| `api/_lib/ia/catalogo.ts` | **Lista permitida** de modelos gratuitos |
| `api/_lib/ia/funcionalidades.ts` | Para cada função: temperatura, máximo de saída, prazo, validador |
| `api/_lib/ia/politicaGratuita.ts` | Travas da seção 7 |
| `api/_lib/ia/executar.ts` | Seleção, fallback, prazo total |
| `api/_lib/ia/erros.ts` | Classificação de erros |
| `api/_lib/ia/cotas.ts` | Reserva e conclusão via RPC |
| `api/_lib/ia/repositorio.ts` | Acesso ao Supabase com service role |
| `api/_lib/ia/cripto.ts` | AES-256-GCM |
| `api/_lib/ia/provedores/cloudflare.ts` | Adaptador |
| `api/_lib/ia/provedores/gemini.ts` | Adaptador |
| `api/_lib/ia/provedores/openaiCompativel.ts` | Base de Groq e OpenRouter |
| `api/_lib/ia/__tests__/*.test.ts` | Testes |
| `api/ia-admin.ts` | Administração (somente POST) |
| `supabase/migrations/<data>_ia_gateway.sql` | Tabelas e funções SQL |
| `tsconfig.api.json` | Verificação de tipos de `api/` |
| `src/services/iaAdmin.ts` | Cliente da administração |
| `src/components/ia/PainelProvedoresIa.tsx` | Tela (visual pelo Lovable) |

### Alterar

- `api/pontuar.ts`, `api/entender.ts`, `api/perguntar.ts`: ficam finos, chamando `executar`.
- `src/services/perguntarIa.ts`, `src/services/assistente/entenderComIA.ts`, `src/lib/pontuarTexto.ts`: mensagens sem nome fixo de provedor.
- `src/components/assistente/AvisoPontuacao.tsx`, `src/components/cerebro/PainelPerguntarIa.tsx`: novo aviso.
- `src/routes/configuracoes.tsx`: seção "IA", visível só para administradora.

### Adaptadores

Interface única:

```ts
interface Adaptador {
  gerar(p: {
    modelo: string; sistema: string; usuario: string;
    maxSaida: number; temperatura: number; chave: string; contaId?: string;
    sinal: AbortSignal;
  }): Promise<
    | { ok: true; texto: string; tokensEntrada?: number; tokensSaida?: number; cabecalhos: Headers }
    | { ok: false; erro: ErroIa }
  >;
}
```

| Provedor | Endpoint | Autenticação |
|---|---|---|
| Cloudflare | `https://api.cloudflare.com/client/v4/accounts/{conta}/ai/run/{modelo}` | `Authorization: Bearer` |
| Gemini | `https://generativelanguage.googleapis.com/v1beta/models/{modelo}:generateContent` | `x-goog-api-key` |
| OpenRouter | `https://openrouter.ai/api/v1/chat/completions` | `Authorization: Bearer` |
| Groq | `https://api.groq.com/openai/v1/chat/completions` | `Authorization: Bearer` |

Cada modelo do catálogo declara seus parâmetros próprios. O Gemma na Cloudflare usa `chat_template_kwargs: { enable_thinking: false }`. Para modelos com raciocínio (como `gpt-oss`), conferir na documentação como reduzir ou ocultar o raciocínio, porque ele consome o limite de saída.

## 5. Banco de dados

Todas as tabelas com **RLS ligado e nenhuma política**: só a service role (no servidor) acessa.

```
ia_provedores  (id pk, ativo bool default false,
                chave_cifrada, chave_iv, chave_tag, chave_final4, conta_id,
                sem_cobranca_confirmado_em, confirmado_por,
                bloqueado_motivo, cooldown_ate, atualizado_em)

ia_modelos     (provedor, modelo, habilitado bool, limites jsonb,
                verificado_em, encerra_em, cooldown_ate, pk(provedor, modelo))

ia_rotas       (funcionalidade, prioridade int, provedor, modelo, ativo bool,
                pk(funcionalidade, prioridade))

ia_cotas       (provedor, escopo, janela, inicio timestamptz,
                requisicoes int, tokens int, neurons numeric,
                pk(provedor, escopo, janela, inicio))

ia_uso         (id, criado_em, funcionalidade, provedor, modelo, user_id,
                tentativa, resultado, tokens_entrada, tokens_saida,
                estimado bool, neurons, latencia_ms)
```

- `escopo`: nome do modelo (Groq, Gemini) ou `conta` (Cloudflare, OpenRouter).
- `ia_reservar(...)`: em uma única transação, verifica todos os limites e soma a reserva (entrada estimada + saída máxima). Devolve se pode e, se não, quando libera.
- `ia_concluir(...)`: troca a estimativa pelo consumo real e grava em `ia_uso`. Falha sem resposta do provedor também conta como requisição.
- Revogar `execute` dessas funções para `anon` e `authenticated`.
- `ia_uso` **não tem coluna de conteúdo**. Apagar registros com mais de 90 dias.
- O repositório não cria as tabelas antigas nem `app_admins` por migration. Não assumir nada sobre elas.

## 6. Cadastro de provedores, chaves e modelos

### Administradora

Variável `IA_ADMIN_IDS` (IDs do Clerk separados por vírgula), verificada **no servidor** em toda ação. Não usar `publicMetadata` (o `api/webhook.ts` atual grava nele sem verificar assinatura) nem o `useIsAppAdmin` como segurança.

### `POST /api/ia-admin`

Corpo `{ acao, ... }`:

| Ação | Efeito |
|---|---|
| `estado` | Provedores, rotas, uso do dia, bloqueios. Chave só como `final4` |
| `salvar_chave` / `apagar_chave` | Grava cifrada ou remove |
| `confirmar_sem_cobranca` | Registra a declaração da administradora |
| `ativar` / `desativar` | Liga ou desliga provedor ou modelo |
| `salvar_rotas` | Ordem de prioridade por funcionalidade, só com itens do catálogo |
| `testar` | Uma chamada curta, contada na cota |
| `desbloquear` | Remove bloqueio por pagamento ou autenticação, pedindo nova confirmação |

### Variáveis no servidor

| Variável | Uso |
|---|---|
| `IA_CHAVE_MESTRA` | 32 bytes em base64; cifra as chaves |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Acesso às tabelas `ia_*` |
| `IA_ADMIN_IDS` | Administradoras |
| `IA_GATEWAY` | `ligado` ou `desligado` (volta ao comportamento antigo) |
| `GEMINI_API_KEY`, `CLOUDFLARE_*`, `OPENROUTER_API_KEY`, `GROQ_API_KEY` | Alternativa quando não houver chave no banco |

A chave do ambiente **não** dispensa a confirmação de "sem cobrança".

## 7. Garantia de uso gratuito

Todas as camadas precisam passar antes de cada chamada.

1. **Catálogo no código.** A tela só escolhe entre modelos listados em `catalogo.ts`. Incluir modelo novo exige mudança revisada.
2. **Confirmação da conta**, por provedor, com validade de 90 dias (avisar antes de vencer):
   - Cloudflare: conta no **Workers Free**.
   - Gemini: projeto da chave **sem faturamento** vinculado.
   - Groq: organização no plano **Free**.
   - OpenRouter: chave com **limite de gasto zero**; preferir conta sem saldo.
3. **Travas por pedido:**
   - OpenRouter: ID terminado em `:free`; preços zero em `GET /api/v1/models` (cache de 1 h); `provider.max_price = { prompt: 0, completion: 0 }`; sem plugins, sem busca web, sem lista `models` de reserva, sem roteador automático.
   - Cloudflare: não usar créditos de AI Gateway nem modelos que exigem plano pago.
   - Gemini: sem grounding, ferramentas ou cache explícito.
4. **Margem:** parar em 90% de cada limite local.
5. **Bloqueio permanente** até ação manual: HTTP 402, Cloudflare 5035, custo maior que zero informado na resposta, ou modelo respondente diferente do pedido (aceitando apenas versões do mesmo ID).
6. Sem rota elegível: devolver erro (seção 8.4). **Nunca** completar a lista com um modelo pago.

**Limitação a informar à usuária:** o código não consegue provar o plano da conta no Gemini, na Groq ou na Cloudflare. A garantia depende de não cadastrar cartão nem faturamento nessas contas.

## 8. Fallback

### 8.1 Algoritmo

```
rotas = rotas ativas da funcionalidade, por prioridade
para cada rota (máximo 3 chamadas reais):
  pular se: provedor desativado/bloqueado, em cooldown, sem chave,
            reprovado na política gratuita, pedido maior que o limite do modelo,
            ou sem cota reservada
  chamar com prazo = menor(prazo da tentativa, tempo restante)
  sucesso e saída válida → devolver
  senão → classificar, aplicar cooldown/bloqueio, seguir
sem sucesso → erro final
```

Pular uma rota não conta como chamada. Não repetir o mesmo modelo no mesmo pedido.

| Função | Prazo total no servidor | Por tentativa | Prazo atual do cliente |
|---|---|---|---|
| `pontuar` | 17 s | 8 s | 20 s |
| `entender` | 17 s | 8 s | 20 s |
| `perguntar` | 55 s | 25 s | 60 s |

Cooldown e bloqueios ficam **no banco**, porque cada instância serverless tem memória própria.

### 8.2 Classificação de erros

| Categoria | Ação |
|---|---|
| `limite_curto` (por minuto) | Próxima rota; cooldown pelo `retry-after`/reset, ou 60 s |
| `cota_diaria` | Próxima rota; bloquear o escopo até o reset |
| `capacidade` / `temporario` / `timeout` | Próxima rota; após 3 seguidas, cooldown de 2 min |
| `autenticacao` | Próxima rota; bloquear o provedor |
| `pagamento` | Próxima rota **gratuita**; bloquear o provedor |
| `modelo_indisponivel` | Próxima rota; desabilitar o modelo |
| `grande_demais` | Próxima rota com limite maior |
| `pedido_invalido` | Encerrar (erro nosso), sem tentar outros |
| `conteudo_bloqueado` | Encerrar. Não contornar filtro trocando de provedor |
| `saida_invalida` | Uma única tentativa em outra rota |

### 8.3 Sinais por provedor

**Cloudflare** (ler `errors[].code`, não só o HTTP):

| Sinal | Categoria |
|---|---|
| 3036 (429) | `cota_diaria`, até 00:00 UTC |
| 3040 (429) | `capacidade` |
| 3007 (confirmar na tabela oficial) | `timeout` |
| 5035 (403) | `pagamento` |
| 5007 (400) | `modelo_indisponivel` |
| 401 / 403 sem 5035 | `autenticacao` |

**Gemini:**

| Sinal | Categoria |
|---|---|
| 429 `RESOURCE_EXHAUSTED` | Ler `QuotaFailure` e `RetryInfo.retryDelay`; cota diária ou curta |
| 429 sem detalhes (acontece) | `limite_curto` com espera crescente |
| 429 com `limit: 0` | Modelo sem cota gratuita: `modelo_indisponivel` |
| 503 `UNAVAILABLE` | `capacidade` |
| 404 | `modelo_indisponivel` |
| 400 com chave inválida, 401, 403 | `autenticacao` |
| `promptFeedback.blockReason` ou resposta bloqueada | `conteudo_bloqueado` |

O reset diário do Gemini é à meia-noite do horário do Pacífico (conferir).

**OpenRouter:**

| Sinal | Categoria |
|---|---|
| 429 com `X-RateLimit-Reset` (milissegundos desde 1970) | `limite_curto` ou `cota_diaria` |
| 429 com `error.metadata.provider_code` | Limite do provedor de origem: cooldown só daquele modelo |
| 429 com `X-Should-Retry: false` | `grande_demais` |
| 402 | `pagamento` (saldo negativo atinge até modelos grátis) |
| 403 com `limit_source` de orçamento | Bloquear o provedor |
| Erro no corpo ou `finish_reason: "error"` | `temporario`, mesmo com HTTP 200 |

Consultar `GET /api/v1/key` (`free_model_daily_requests`) para corrigir o contador local. Não usar streaming.

**Groq:**

| Sinal | Categoria |
|---|---|
| 429 + `retry-after` (segundos) | `limite_curto` ou `cota_diaria` |
| `x-ratelimit-remaining-*` e `x-ratelimit-reset-*` | Ajustar contadores |
| 401 / 403 | `autenticacao` |
| 404 ou modelo descontinuado | `modelo_indisponivel` |
| 413 | `grande_demais` |
| 5xx | `temporario` |

### 8.4 Contrato com o app

| Situação | `pontuar` | `entender` / `perguntar` |
|---|---|---|
| Sem alternativa gratuita por cota | 429 `{erro:"limite", liberaEm}` | 429 `{erro:"limite-diario", liberaEm}` |
| Limite por usuário | 429 `{erro:"limite"}` | 429 `{erro:"muitas"}` |
| Nenhum provedor configurado ou confirmado | 503 `{erro:"nao-configurado"}` | idem |
| Falha geral | 502 `{erro:"ia"}` | 502 `{erro:"ia"}` |

`liberaEm` é novo e opcional. Mensagem sugerida: "A IA gratuita está indisponível agora. Nada foi cobrado. Tente novamente mais tarde."

## 9. Rotas iniciais

| Função | 1ª | 2ª | 3ª |
|---|---|---|---|
| `entender` | Cloudflare Gemma 4 26B | Groq `openai/gpt-oss-20b` | Gemini `gemini-3.1-flash-lite` |
| `pontuar` | Gemini `gemini-3.1-flash-lite` | Cloudflare Gemma 4 26B | Groq `openai/gpt-oss-20b` |
| `perguntar` | Cloudflare Gemma 4 26B | Groq `openai/gpt-oss-120b` | desligada (ver seção 11) |

- OpenRouter entra desativado. A implementadora consulta o catálogo dele, testa modelos `:free` em português e propõe até dois.
- Antes de ativar qualquer reserva, rodar o conjunto de avaliação da seção 13.
- `maxSaida`: `entender` 100, `perguntar` 1.500, `pontuar` 2.048 (atuais).

## 10. Consumo e redução de chamadas

Controle:

- Antes: estimar tokens (caracteres ÷ 4, arredondando para cima, com 20% de folga).
- Depois: usar o consumo informado (`usage`, `usageMetadata`). Sem ele, manter a estimativa e marcar `estimado`.
- Painel: requisições, tokens e neurons do dia por provedor, percentual da cota, próximo reset, quantas vezes houve fallback.
- Cota por usuário/dia, para uma pessoa não gastar tudo: começar com 30 em `perguntar`, 100 em `entender`, 150 em `pontuar`.

Redução:

1. Manter `interpretarComando` (regex) antes da IA.
2. Manter o mínimo de 3 palavras em `pontuarTexto`.
3. Impedir clique duplo e pedidos iguais simultâneos no cliente.
4. Cache em memória, por usuário e hash do pedido, por 10 minutos, para `entender` e `pontuar`. Não gravar conteúdo em disco. Sem cache em `perguntar`.
5. Enviar só as anotações necessárias.
6. Não fazer verificações periódicas de saúde que consumam cota.

## 11. Segurança e privacidade

- AES-256-GCM, IV aleatório de 12 bytes por gravação, `provedor` como dado autenticado adicional.
- Chave só escreve: depois de salva, a API nunca a devolve.
- Sanitizar erros: não repassar corpo do provedor ao cliente nem a logs.
- `ia-admin`: somente POST, token válido, ID em `IA_ADMIN_IDS`, `Cache-Control: no-store`.
- No `sw.js`, excluir `/api/` do cache.
- **Dados enviados:** o plano gratuito do Gemini usa o conteúdo para melhorar os produtos do Google. Modelos gratuitos do OpenRouter podem vir de provedores que armazenam dados.
  - No OpenRouter, usar `provider.data_collection: "deny"` por padrão. Se não sobrar endpoint gratuito, a rota fica indisponível.
  - Em `perguntar`, Gemini e OpenRouter só entram se a dona do app autorizar.
  - Verificar a política da Groq antes de ativá-la para anotações.
- Novo aviso, sem prometer um provedor fixo: "O texto é enviado a um serviço externo de IA (Google, Cloudflare, Groq ou OpenRouter), que pode armazená-lo. Não envie dados de pacientes nem dados pessoais." Listar só os provedores ativos e **pedir o aceite de novo** quando a lista aumentar.
- As saídas continuam sem executar ações: preservar a lista fechada de `comandoDaResposta` e a trava `mesmasPalavras`.

## 12. Validação de saída

| Função | Válida quando |
|---|---|
| `entender` | Há JSON com `acao` da lista permitida |
| `pontuar` | Mesmas palavras, na mesma ordem (mesma regra de `mesmasPalavras`, também no servidor) |
| `perguntar` | Texto não vazio; citações `[n]` apontam para anotações enviadas |

Remover blocos de raciocínio antes de validar.

## 13. Testes

Vitest, com `fetch` e repositório falsos. **Nenhum teste automático chama provedor real.**

**Política gratuita (prioridade máxima)**
- Modelo fora do catálogo não é chamado.
- ID do OpenRouter sem `:free`, ou com qualquer preço maior que zero, é recusado.
- Confirmação ausente ou vencida impede a chamada.
- 402, 5035 e custo maior que zero bloqueiam o provedor.
- Sem rotas elegíveis: zero chamadas externas e erro informado.
- Banco fora do ar: zero chamadas.
- `GEMINI_MODEL` definido não altera a rota.

**Fallback**
- Um teste por linha das tabelas da seção 8.3.
- Máximo de 3 chamadas e prazo total respeitado (relógio falso).
- Cooldown é respeitado e expira.
- `pedido_invalido` e `conteudo_bloqueado` não passam adiante.

**Cotas**
- Reservas simultâneas não ultrapassam o limite (testar a RPC em banco de teste).
- Virada do dia em UTC e no horário do Pacífico.
- Consumo real substitui a estimativa.

**Segurança**
- Sem token: 401. Usuário comum em `ia-admin`: 403.
- Nenhuma resposta ou log contém chave ou conteúdo.
- Cifra adulterada falha.
- `anon` e `authenticated` não leem `ia_*` nem executam as RPCs.

**Compatibilidade**
- Os códigos de erro atuais produzem as mesmas reações no cliente.
- `npm run build`, `npx vitest run` (a análise anterior registrou 652 testes passando) e `tsc` em `api/` sem erros novos. O projeto já tem 44 erros de tipo: não aumentar.

**Manual, antes de ativar uma reserva**
- 20 frases de comando, 10 ditados e 10 perguntas em português, fictícios e sem dados pessoais, em cada modelo. Registrar acertos e tempo.
- Conferir nos painéis dos quatro provedores que o gasto é zero.

## 14. Publicação e reversão

1. Aplicar a migration (mostrar o SQL e pedir autorização).
2. Configurar as variáveis na Vercel.
3. Publicar com `IA_GATEWAY=desligado`.
4. Confirmar as contas e testar cada provedor pela ação `testar`.
5. Ligar, começando só com os provedores atuais (Cloudflare e Gemini).
6. Acrescentar Groq e OpenRouter um por vez.

Reversão: `IA_GATEWAY=desligado` e novo deploy. O caminho antigo ignora `GEMINI_MODEL` também. Removê-lo depois de duas semanas estáveis.

## 15. Fases

| Fase | Entrega | Pronto quando |
|---|---|---|
| 1 | Código comum (`auth`, limite) sem mudar comportamento | Testes passam; três funções iguais |
| 2 | Gateway, adaptadores Cloudflare e Gemini, política gratuita | Testes das seções 7 e 8 passam |
| 3 | Banco, cotas, `IA_GATEWAY` | Uso registrado sem conteúdo |
| 4 | Groq e OpenRouter, avisos e `sw.js` | Avaliação manual aprovada |
| 5 | `ia-admin` e tela (Lovable) | Cadastro, prioridades e consumo funcionando |

Parar ao fim de cada fase e aguardar autorização. Até a fase 5, chaves por variável de ambiente, e confirmações e rotas inseridas por SQL.

## 16. Decisões da dona do projeto

| Pergunta | Padrão se não responder |
|---|---|
| `perguntar` pode usar Gemini ou OpenRouter? | Não |
| Fazer a tela de administração agora? | Só na fase 5 |
| Comprar 10 créditos no OpenRouter para ter 1.000 req/dia? | **Não** (é um gasto) |
| Cotas por usuário da seção 10 servem? | Sim |

## 17. Fora do escopo, mas urgente

Registrado em `00_MAPA_TECNICO.md`: webhooks sem verificação de assinatura e segredo do R2 exposto no frontend. O repositório está **público**. Tratar antes de guardar mais chaves no projeto.

## Fontes

- Cloudflare: [preços](https://developers.cloudflare.com/workers-ai/platform/pricing/), [erros](https://developers.cloudflare.com/workers-ai/platform/errors/), [modelos que exigem plano pago](https://developers.cloudflare.com/changelog/post/2026-07-28-models-require-workers-paid/), [Gemma 4 26B](https://developers.cloudflare.com/workers-ai/models/gemma-4-26b-a4b-it/)
- Gemini: [limites](https://ai.google.dev/gemini-api/docs/rate-limits.md.txt), [preços e uso de dados](https://ai.google.dev/pricing), [descontinuações](https://ai.google.dev/gemini-api/docs/deprecations?hl=en)
- OpenRouter: [limites](https://openrouter.ai/docs/api-reference/limits.md), [roteamento](https://openrouter.ai/docs/guides/routing/provider-selection.md)
- Groq: [limites (oficial)](https://console.groq.com/docs/rate-limits), [plano gratuito (terceiro)](https://luciqa.com/blog/groq-free-tier-rate-limits/)
