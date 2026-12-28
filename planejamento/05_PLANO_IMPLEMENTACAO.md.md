# 05 — Plano de Implementação e Testes (Revisa Flash)

Instruções para a IA programadora que vai executar as etapas 01 a 04.
Base analisada: commit `20a0accb`. Plano elaborado em 29/12/2026 sobre `00_MAPA_TECNICO.md`, `01_ARQUITETURA_IA.md`, `02_ZETTELKASTEN.md`, `03_ASSISTENTE_VOZ.md` e `04_INTEGRACOES_INTERFACE.md`.
Este documento não implementa nada. Ele define a ordem, as travas e os critérios. Cada fase só começa com autorização escrita da dona do projeto.

## Resumo em português simples

- As quatro etapas viram uma fila única de fases pequenas. Uma fase por vez, com autorização, teste e relatório antes da próxima.
- Primeiro a segurança urgente (chave exposta e webhooks sem assinatura), depois o porteiro de IA, depois o Zettelkasten, depois a voz, por último as integrações de tela.
- Nada liga sozinho: toda novidade tem uma chave desligada por padrão.
- Se algo der errado, desligar a chave resolve em segundos; reverter o commit resolve em minutos. Nenhuma tabela é apagada.
- Flashcards, revisões, sincronização e o texto das suas notas têm testes de "não mudou nada" em toda fase.
- Ao fim de cada fase, a IA gera um prompt completo para você abrir conversa nova na fase seguinte.

---

## 0. Regras obrigatórias (valem para todas as fases)

- Executar somente a fase autorizada. Nada de "aproveitar e já fazer" outra.
- Explicar em português simples o que vai mudar, antes de editar. Esperar o "autorizado".
- Não instalar dependências. Não reescrever histórico (Lovable). UTF-8 sem BOM, LF, sem gravar arquivos com PowerShell.
- Nenhuma chave de IA no navegador, em log ou em resposta. Nunca registrar texto de nota, card ou pergunta.
- Toda consulta filtra `user_id`. Toda escrita nova passa por ação explícita da usuária, pelos caminhos que já existem.
- Não alterar `study_notes`, `flashcards` (schema v16), `DB_NAME`, `CURRENT_DB_VERSION`, FSRS, `motorDeSync.ts`.
- `db.ts`, `esquemas.ts`, `notasSync.ts` e `prepararSaida.ts` só mudam nas fases Z2 e I2, com autorização específica.
- IA só pelo gateway do `01`. Só gratuito, falhar fechado. Sem rota elegível: erro informado, nunca modelo pago.
- Verificação: `npm run build`, `npx vitest run`, `npx tsc --noEmit` e (a partir de A1) `npx tsc -p tsconfig.api.json --noEmit`. Lint não rodar, salvo pedido dela (este plano prevalece sobre a menção a lint no `02`).
- A IA testa no ambiente dela e, ao final, lista os comandos para ela confirmar no terminal. Separar "verificado" de "informado".
- Entregar arquivos completos em partes pequenas. Se `.zip`, dar o `Expand-Archive` com o caminho real (`C:\Users\vande\revisa-flash`).
- SQL: mostrar antes, backup, ela mesma roda, conferência escrita, e só depois publicar o código.
- Ao fim da fase: relatório + prompt de continuação completo + parar.

---

## 1. Coerência entre os documentos (ajustes que este plano resolve)

Divergências encontradas ao cruzar os quatro documentos. A resolução abaixo é a que vale.

| # | Achado | Resolução |
| --- | --- | --- |
| C1 | `03` diz que V2 precisa só da fase 2 do `01`, mas cota diária por usuária, cooldown persistente e avisos genéricos só existem nas fases 3 e 4 | V2 exige A3 e A4 concluídas. A ordem da seção 2 já garante isso |
| C2 | `03` testa `abrir_nota_existente` (§12.2) mas a intenção não está na lista fechada (§2) | Em V3, acrescentar `abrir_nota_existente` à lista fechada do validador e ao mapa do cliente. Antes de V3 ela não existe |
| C3 | `03` lista `api/_lib/ia/funcionalidades.ts` como "criar", mas o `01` já o cria | A partir de A2 o arquivo existe: todas as fases seguintes apenas o alteram |
| C4 | `03` §10 põe Gemini como 3ª rota de `entender_rico`, mas §14 proíbe Gemini em contexto de aula | Rota cadastrada com `ativo=false`. A política gratuita valida a lista de provedores permitidos por tarefa, não só o catálogo global |
| C5 | `02` não diz em que fase `candidatas.ts` nasce, mas `03` V4 e `02` Z3 o consomem | `candidatas.ts` (índice invertido, sem IA) nasce em Z1 |
| C6 | `04` I3 acrescenta link "Mapa" nas páginas de assunto/conceito, mas o mapa só existe em Z5 e o `04` não lista essa dependência | Z5 entra antes de I3 na fila |
| C7 | `03` "anexar à nota" não define se altera a nota ou cria bloco | Padrão: acrescentar ao final da nota aberta pelo caminho de edição existente, só após aprovar. O texto anterior é prefixo exato do texto final; nada do que existia é reescrito. Alternativa (bloco novo) só se ela decidir |
| C8 | `03` `pesquisar_depois` cria tarefa, mas não diz por qual caminho | Usar a função de criação que já existe no serviço do plano de estudos (confirmar nome em E0). Gravar `study_tasks` direto é proibido: quebra blocos e ocorrências. Se não houver função adequada, parar e perguntar |
| C9 | `04` I4 admite endpoint novo para `sugerir_cards` | Reutilizar `api/conectar.ts` com `tarefa='sugerir_cards'`. Nenhuma função nova da Vercel. Total de funções novas em todo o projeto: `ia-admin.ts` (A5) e `conectar.ts` (Z3). Conferir o teto atual do plano Hobby em E0 |
| C10 | Cotas de `entender` (100/dia no `01`) e `entender_rico` (120/dia no `03`) se sobrepõem | Um único balde diário por usuária para as duas somadas: 120/dia, 8/min combinados |
| C11 | `01` deixa o ajuste do `sw.js` (excluir `/api/` do cache) para a fase 4 | Antecipar para A1: é uma linha, evita armadilha de cache em qualquer GET futuro |
| C12 | `02` manda rodar lint; a preferência dela é não rodar | Sem lint por padrão (seção 0) |
| C13 | `02` proíbe mexer em `CURRENT_DB_VERSION`, mas o RxDB pode exigir aumento de versão ao acrescentar coleção em banco existente | Em Z2 (e repetir em I2): teste obrigatório de abrir banco existente com as coleções novas e de abrir o banco novo com o código anterior. Se o RxDB exigir aumento de versão, parar e pedir autorização; não decidir sozinha |
| C14 | `03` §5 mostra "JSON" com uniões de tipo e chave acentuada (`sinônimos`) | O formato real vive em `tipos.ts` com validador explícito; chaves sem acento (`sinonimos`). O exemplo do documento é ilustrativo |
| C15 | `04` proíbe corrigir o bug `updatedAt`×`updated_at` dos cards, e ao mesmo tempo testa campos do card | Testes de I1–I4 apenas leem cards. Nenhuma fase escreve em card fora do formulário existente |

---

## 2. Ordem de implementação (fila única)

Cada linha é uma autorização. IDs novos (E0, S1, A1…A5) mapeiam as fases dos documentos.

| Ordem | ID | Origem | Entrega resumida | Precisa de | SQL | Risco |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | E0 | este plano | Baseline e conferência, sem código | — | não | nenhum |
| 2 | S1 | `00` §7 | Segredo do R2 fora do navegador; assinatura nos webhooks | E0 | talvez | médio |
| 3 | A1 | `01` F1 | `auth.ts`, `limiteUsuario.ts`, `tsconfig.api.json`, `sw.js` sem cache de `/api/` | S1 | não | baixo |
| 4 | A2 | `01` F2 | Gateway, adaptadores Cloudflare/Gemini, política gratuita, catálogo | A1 | não | médio |
| 5 | A3 | `01` F3 | Tabelas `ia_*`, RPCs de cota, `IA_GATEWAY` | A2 + S1 | sim | alto |
| 6 | A4 | `01` F4 | Groq/OpenRouter (desativados), avisos genéricos, avaliação manual | A3 | não | médio |
| 7 | Z1 | `02` Z1 | Ligações sem IA, backlinks, duplicadas locais, painel, página da ficha, `candidatas.ts` | A4 (ordem; só Z1 não usa IA) | não | baixo |
| 8 | Z2 | `02` Z2 | `study_note_analises` + `study_note_links`, sync, correção `chaveCursor`, aceitar/recusar | Z1 + SQL | sim | alto |
| 9 | Z3 | `02` Z3 | `api/conectar.ts`, conceitos/relações por IA, consentimento, página do conceito | Z2 + A3 | rotas | médio |
| 10 | V1 | `03` V1 | `contextoDaTela.ts` + testes, comportamento atual intacto | — | não | baixo |
| 11 | V2 | `03` V2 | `entender_rico`, intenções `duvida`/`pesquisar_depois`/`anexar_a_nota`, confirmações | A4 + V1 | rotas | médio |
| 12 | V3 | `03` V3 | `motivo_erro`, `criar_nota_conceito`, `abrir_nota_existente` (C2) | V2 + Z1 | não | médio |
| 13 | Z4 | `02` Z4 | Duplicadas por IA + complementos | Z3 | não | baixo |
| 14 | Z5 | `02` Z5 | Mapa SVG, limites, teclado, lista equivalente | Z1 (após Z3 na fila) | não | baixo |
| 15 | V4 | `03` V4 | `ligar_notas` com candidatas, aceite grava em `study_note_links` | V2 + Z2 | não | médio |
| 16 | I1 | `04` I1 | `PainelNotasRelacionadas` + slots somente leitura (aula, questão, erro, revisão) | Z1 | não | baixo |
| 17 | I2 | `04` I2 | `study_note_refs` (SQL + sync + exportar), aceitar/recusar card↔nota, erro↔nota, questão↔nota | I1 + Z2 + SQL | sim | alto |
| 18 | I3 | `04` I3 | "Criar card desta nota" manual, painéis de cards, seções Cards/Erros, trilha, link Mapa | I2 + Z5 (C6) | não | médio |
| 19 | I4 | `04` I4 | `sugerir_cards` via `conectar.ts`, consentimento, evitar repetida | I3 + Z3 | rotas | médio |
| 20 | V5 | `03` V5 | Modo contínuo com confirmação na aula, chave "Assistente estendido" | V2–V4 | não | médio |
| 21 | I5 | `04` I5 | `BotaoAssistente` único no layout (remove duplicata do V5), `Alt+M`, cliques, celular só se autorizada | I1–I4 + V5 | não | médio |
| 22 | A5 | `01` F5 | `ia-admin` + tela de provedores (Lovable) — opcional, por último | A3/A4 | não | baixo |

Trocas permitidas (só com ela pedindo): V1 e I1 podem subir para logo após Z1 (são leitura/estrutural, baixo risco). Z5 pode vir logo após Z1 se ela quiser o mapa cedo. Nada mais muda de lugar.

Pacotes opcionais para economizar conversas: V1+V2 podem ser autorizados juntos; Z4+Z5 juntos. As travas e testes continuam valendo por fase.

---

## 3. Mapa de dependências

```text
E0 ─ S1 ─ A1 ─ A2 ─ A3 ─ A4 ─┬─ Z1 ─ Z2 ─ Z3 ─┬─ Z4
                             │        │       ├─ Z5 ──────────┐
                             │        │       └─ V1 ─ V2 ─ V3 ─┼─ V4 ─┐
                             │        │              (V3←Z1)  │      │
                             │        └────────────── I1 ─ I2 ─ I3 ─ I4 ─ V5 ─ I5
                             │                                (I3←Z5)      (I5←V5)
                             └─ A5 (opcional, último)
```

Regras de ouro:
- Nenhuma fase que escreve no banco (Z2, I2) publica código antes do SQL aplicado e conferido.
- Nenhuma tarefa de IA nova (Z3, V2, I4) ativa rota antes da avaliação manual da fase.
- A3 é a única fase que guarda chaves no banco: S1 é pré-requisito duro dela.

---

## 4. Arquivos

As listas completas de criar/alterar por fase estão nos documentos de origem (`01` §4, `02` §7, `03` §9, `04` §6). Este plano define a coordenação dos arquivos compartilhados, que é onde nasce conflito.

### 4.1 Arquivos compartilhados — quem toca e quando

| Arquivo | Fases que tocam | Regra |
| --- | --- | --- |
| `src/lib/db.ts` (~2.500 linhas) | Z2 (+2 coleções), I2 (+1) | Só `addCollections` + import. Nunca versão. Autorização específica por fase |
| `src/services/notas/esquemas.ts` | Z2, I2 | Esquemas novos `version: 0`, reaproveitando `comuns` |
| `src/services/notas/notasSync.ts` | Z2 (correção `chaveCursor` + 2 tabelas), I2 (+1) | Tabelas novas no fim de `TABELAS`, `guardarCopia: false`, sufixo próprio de cursor. As duas chaves antigas não mudam |
| `src/services/notas/prepararSaida.ts` | Z2, I2 | Exportar/apagar/sair incluem as tabelas novas |
| `src/routes/configuracoes.tsx` | Z3, V5, I4, A5 | Cada fase acrescenta só a sua chave/seção. Nunca refatorar o arquivo |
| `api/_lib/ia/funcionalidades.ts` | A2 cria; Z3, V2, I4 alteram | Uma tarefa nova por fase, com validador próprio |
| `api/entender.ts` | A2/A3 afinam; V2 enriquece | Contrato de erro atual preservado até V2; V2 acrescenta campos, não remove |
| `api/conectar.ts` | Z3 cria; I4 alteram (C9) | Aceita `tarefa`; I4 não cria endpoint |
| `src/router.tsx` | Z1/Z3 (nota, conceito), Z5 (mapa) | Rotas com `protegida`; `sw.js` já cobre `/cerebro/...` |
| `BlocoAnotacao.tsx`, `BlocoDoDiario.tsx`, `useNotasDoDia.tsx` | Z1 (slot `conexoes`) | Lógica fora, nos hooks novos |
| `cerebro.assunto.tsx`, `PaginaDoAssunto.tsx` | Z3 (conceitos), I3 (cards/erros/mapa) | Seções acrescentadas, nada removido |
| `PainelConexoes.tsx` | Z1 cria; I3 estende | Seção de cards é bloco novo |
| `src/routes/flashcards.tsx` (~2.600 linhas, 16 erros de tipo) | I2/I3 | Só item de menu. Sem refatorar, sem "consertar" tipos vizinhos |
| `src/hooks/useDitadoVoz.ts` | V5 | Novo modo sem alterar os dois atuais |
| Layout raiz (confirmar em E0) | I5 | Um único `BotaoAssistente`; remover o que V5 montou na aula |
| `public/sw.js` | A1 (C11) | Só excluir `/api/` do cache |
| `supabase/migrations/` | A3, Z2, I2 | Um arquivo por fase, na ordem da fila |

### 4.2 Nunca alterar (todas as fases)

`FlashcardContext.tsx` (lógica — só chamar a função de criar card que já existe), `src/lib/fsrs/*`, `src/hooks/useFSRS.ts`, schema v16 de flashcards, `motorDeSync.ts`, `notasRepositorio.ts` (só importar), `reconhecerAssuntos.ts` (só importar), `enviarAoCaderno.ts`, `api/pontuar.ts` e `api/perguntar.ts` além do afinamento de A2/A3, os dois sistemas de revisão, o bloqueio de teste no cliente.

### 4.3 Conferir nomes em E0 (marcados "confirmar" nos docs)

Telas de questão/simulado, caderno de erros, revisão; menu do card; layout raiz; função de criar card no `FlashcardContext`; função de criar tarefa no serviço do plano (C8); campos do formulário de erro; teto de funções da Vercel Hobby.

---

## 5. Testes

Vitest, `fetch` e repositório falsos. Nenhum teste automático chama provedor real. Linha de base do `00`: 652 testes em 57 arquivos, 44 erros de tipo (16 em flashcards). Medir de novo em E0; nunca piorar.

### 5.1 Invariantes globais (rodam em toda fase, junto da suíte)

| Invariante | Teste |
| --- | --- |
| Nota intocada | Após qualquer operação dos módulos novos sem aprovação: `texto`, `texto_ditado`, `vinculos`, `updated_at`, `rev_local`, `pendente` idênticos |
| Card intocado | Nenhuma operação nova escreve em `flashcards`; frente, verso, `topico`, agendamento e `updatedAt` idênticos (C15) |
| Isolamento | Toda consulta filtra `user_id`; dado de outra conta nunca aparece; troca de conta limpa painéis e caches |
| Sigilo | Nenhuma resposta ou log contém chave, prompt de sistema ou conteúdo de nota/card |
| Falhar fechado | Sem consentimento, sem cota, sem rota elegível ou banco fora do ar: zero chamadas externas |
| Escrita livre | Falha de IA, offline ou cota nunca impedem escrever, salvar, revisar ou usar flashcards |
| Celular | `useRecursosDesktop` falso: nada novo renderiza (salvo opção B autorizada em I5) |

### 5.2 Por fase (resumo; detalhes nos docs de origem)

| Fase | Famílias de teste |
| --- | --- |
| A1 | Auth e limite idênticos aos atuais; três endpoints com mesmo contrato; `sw.js` não cacheia `/api/` |
| A2 | Política gratuita (`01` §13): catálogo, confirmação vencida, 402/5035/custo>0 bloqueiam, `GEMINI_MODEL` ignorado; fallback por linha das tabelas 8.3; máx. 3 chamadas; prazo com relógio falso; validação de saída (`mesmasPalavras`, lista fechada, citações `[n]`) |
| A3 | RPC de reserva concorrente em banco de teste; virada UTC e Pacífico; consumo real substitui estimativa; `anon`/`authenticated` sem leitura nem `execute`; `ia_uso` sem conteúdo; `IA_GATEWAY=desligado` reproduz comportamento antigo |
| A4 | Avisos sem nome fixo de provedor; novo aceite quando a lista cresce; OpenRouter `:free` + preço zero + `data_collection: deny`; avaliação manual aprovada antes de ativar reserva |
| Z1 | Citação sem `[[ ]]`, plural/acento, palavra curta/genérica/sigla minúscula não ligam; backlink com texto inverso; só disciplina não liga; duplicadas locais ("não aumenta" ≠ "aumenta"); 2.000 fichas indexadas < 200 ms |
| Z2 | Quatro cursores distintos, dois antigos intactos; mesmo id em dois aparelhos não duplica; decisão vence sugestão; recusa sobrevive a reanálise e a sugestão de outro aparelho; texto mudado esconde sugestão; excluída some/desfeita volta; conflito ignorado; exportação com 4 tabelas; abrir banco existente + rollback (C13); dois navegadores |
| Z3 | Sem consentimento: zero chamadas; mesmo hash: zero; JSON inválido/número não enviado/tipo desconhecido: nada gravado; fila de uma por vez; desligar interrompe na hora; "Apagar sugestões" mantém decisões |
| V1 | Contexto por rota com limites de caracteres; tela sem contexto → `geral`; comportamento do assistente atual inalterado |
| V2 | 18/20 variações por intenção; fora do escopo → `sem_acao`; preservação até aprovar; anexar mantém texto anterior como prefixo exato (C7); tarefa criada pelo serviço existente (C8); cache de recusa 10 min; fala curta × mudo |
| V3 | Duplicata idêntica → `abrir_nota_existente`; parecida mostra aviso e deixa decidir; erro pré-preenchido só grava com confirmação |
| Z4 | Complementos são perguntas, não afirmações; nada inserido sem clique; doses/números inventados reprovam a avaliação |
| Z5 | Limites 60/150; posições determinísticas; filtros; teclado; lista equivalente |
| V4 | Aceite cria `registro='decisao'`, `estado='aceita'`; backlink do outro lado; candidatas ≤ 5, resumo ≤ 50 chars, nunca de outra conta |
| I1 | Ordem citação > subtópico > tópico; ≤ 5; painéis com todos os estados; nada grava |
| I2 | Cinco cursores; refs com decisão vencendo sugestão; falha em refs não impede envio de notas; exportar com 5 tabelas; sair apaga só o enviado; dois navegadores; rollback (C13) |
| I3 | Card só existe depois de salvar no formulário existente; nenhum card automático; trilha e voltar do navegador |
| I4 | Duas chaves de consentimento; frente parecida ≥ 0,8 → aviso em vez de sugestão; ≤ 3 itens validados; cota/offline com "Nada foi cobrado" |
| V5 | Modo antigo intacto; pausas longas disparam fluxo rico; chave desligada por padrão |
| I5 | Um único botão; nenhum em prova de simulado; `Alt+M` com `aria-keyshortcuts`; metas de cliques (`04` §3.4); celular inalterado sem opção B |
| A5 | Usuário comum → 403; só POST; chave nunca devolvida; `no-store` |

### 5.3 Avaliações manuais (antes de ativar qualquer rota nova)

| Fase | Conjunto | Meta |
| --- | --- | --- |
| A4 | 20 comandos, 10 ditados, 10 perguntas por modelo, fictícios | Acertos e tempo registrados; gasto zero nos painéis |
| Z3 | 30 pares fictícios (sinônimos, contraditórios, repetidos, falsos amigos) | ≤ 2 ligações erradas por 10 sugeridas |
| V2 | 30 frases em português | ≥ 90% intenções, ≥ 80% conceitos corretos |
| I4 | 10 notas + 10 cards fictícios | ≥ 8/10 úteis; zero fato inventado; zero repetida; gasto zero |

### 5.4 Integração final (após I5, antes de liberar para uso real)

Roteiro de ponta a ponta com IA falsa: falar → confirmar → ligação aceita → backlink → mapa; nota → formulário de card → agendamento intacto; erro → ref aceita → painel; exportação com as 5 tabelas; troca de conta sem vazamento; `IA_GATEWAY=desligado` reproduz o app antigo.

---

## 6. Critérios de aceitação

### 6.1 Portão universal (toda fase só é "pronta" se todos passarem)

1. `npm run build` sem erro; `npx vitest run` com a suíte anterior + nova toda verde; `npx tsc --noEmit` ≤ baseline; `tsc` de `api/` limpo (a partir de A1).
2. Invariantes da seção 5.1 verdes.
3. Zero chamadas externas nos testes automáticos.
4. Nada gravado sem clique em nenhum caminho novo.
5. Ensaio de reversão feito (seção 9.4) e descrito no relatório.
6. Relatório entregue: arquivos criados/alterados, resultados, o que não mudou, riscos, como desfazer, prompt da próxima fase.
7. Autorização dela registrada antes de começar a fase seguinte.

### 6.2 Específicos por marco

| Marco | Critério extra |
| --- | --- |
| S1 | Nenhuma chave de escrita no bundle do navegador; webhook sem assinatura válida → 401/403; segredo antigo rotacionado |
| A3 | SQL conferido (RLS ligado, sem políticas em `ia_*`, `execute` revogado); publicado com `IA_GATEWAY=desligado`; ligar só depois de `testar` cada provedor |
| A4 | Avaliação manual aprovada; gasto zero conferido nos painéis; Groq só após política de dados confirmada |
| Z2 / I2 | SQL antes do código; 4 políticas por tabela, 0 linhas; dois navegadores sincronizam; código anterior abre o banco novo |
| Z3 / V2 / I4 | Consentimento desligado por padrão; avaliação manual aprovada; rotas novas com `ativo=false` até aprovação |
| Z5 | Limites e teclado conferidos; lista equivalente navega igual |
| I5 | Metas de cliques medidas na tela; um único microfone; celular inalterado (ou opção B autorizada e testada) |
| Geral | Gasto zero em todos os painéis de provedor durante toda a implantação |

---

## 7. Riscos de incompatibilidade

| Risco | Onde morde | Mitigação | Detecção |
| --- | --- | --- | --- |
| RxDB exigir aumento de versão ao adicionar coleção | Z2, I2 | Teste de banco existente + rollback antes de publicar (C13); parar se exigir | Erro ao abrir o banco |
| Colisão de cursores (`chaveCursor`) | Z2, I2 | Sufixo por tabela; teste dos 5 cursores; chaves antigas intactas | Dados param de baixar |
| Bug `updatedAt`×`updated_at` dos cards | I2–I4 | Não corrigir nem depender dele; refs usam `server_updated_at` próprio | Testes de card intocado |
| Limitador/cache em memória por instância serverless | A1–A4, V2, I4 | Cota e cooldown no banco; caches de 10 min são melhor esforço, nunca corretude | Contagem no painel `ia_uso` |
| Teto de funções da Vercel Hobby | Z3, A5 | Só 2 funções novas em todo o projeto (C9); conferir teto em E0 | Falha de deploy |
| Cotas gratuitas mudarem (Groq é fonte de terceiros; Gemini descontinua) | A4+ | Reconferir antes de A4 e de cada ativação; `encerra_em` no catálogo; falhar fechado | 429/404 classificados |
| Raciocínio do `gpt-oss` consumir saída | A4, Z3, V2, I4 | Parâmetro de reduzir raciocínio por modelo; validar JSON após remover blocos | `saida_invalida` |
| Injeção de ordem dentro do texto de estudo | Z3, V2, I4 | Instrução no servidor; lista fechada; `mesmasPalavras`; saída nunca executa ação | Testes de validação |
| Privacidade (Gemini free treina com dados; Groq não confirmada) | A4, Z3, V2, I4 | Rotas desativadas por padrão; allowlist por tarefa (C4); consentimento com lista de provedores e novo aceite | Auditoria de rotas ativas |
| Lovable reescrever histórico / conflito em arquivos grandes | todas | Branch curta por fase a partir da `main` mais recente; reconferir commit no início; nunca force-push | `git log` divergente |
| Escrita direta em `study_tasks` quebrar plano | V2 | Só pelo serviço existente (C8); parar se não houver função | Testes do plano |
| Web Speech só no Chrome e com internet | V1–V5 | Comandos locais e modo aula antigo intactos; estados de microfone indisponível | Teste de offline |
| Regressão no celular | I1–I5 | `useRecursosDesktop` como portão; teste com falso | Suíte de UI |
| Duas implementações de revisão | todas | Fora do escopo; nenhuma fase importa `lib/fsrs/service.ts` para "unificar" | Revisão de imports |
| `id` SHA-256 via `crypto.subtle` fora de contexto seguro | Z2, I2 | Só no navegador (contexto seguro) e no servidor via `node:crypto`; teste do formato de 64 chars | Teste de id |

---

## 8. Preservação das funcionalidades existentes

- Flashcards: criação, revisão, agendamento, sync e telas exatamente como hoje. A única escrita nova é o formulário existente, aberto por clique, com ela editando.
- Notas: o texto ditado nunca é reescrito; anexar (V2) só após aprovar e com o texto anterior como prefixo exato; nenhuma fusão/exclusão automática.
- Revisões espaçadas: nenhum campo de agendamento tocado; nenhum card sugerido durante revisão.
- Assistente atual: comandos regex, modo aula antigo e pontuação com `mesmasPalavras` intactos até as fases que os estendem; contratos de erro dos endpoints preservados.
- Offline: navegar, escrever, marcar e revisar continuam sem internet; só a parte com IA para.
- Exportar/apagar/sair: passam a incluir as tabelas novas, sem mudar o formato das antigas.
- Fora do escopo em todas as fases: unificar revisões, corrigir sync de cards, bloqueio de teste no cliente, refatorar arquivos grandes, embeddings, mesclagem de notas, `ts-fsrs`.

---

## 9. Implantação gradual e reversão

### 9.1 Pipeline de cada fase

1. Puxar a `main` mais recente; conferir o commit; se mudou desde o analisado, reconferir as partes afetadas.
2. Branch curta `fase/<id>`; explicar o plano em português simples; esperar autorização.
3. Editar só a fase; rodar testes; entregar relatório + comandos para ela.
4. Ela confirma no terminal, revisa e faz merge pelo GitHub (Lovable sincroniza).
5. Se a fase tem SQL: leitura prévia → backup → ela roda → conferência escrita → só então publicar código.
6. Publicar com as chaves novas desligadas; ligar só para a conta dela; observar; depois liberar.

### 9.2 Chaves e padrões

| Chave | Onde | Padrão | Fase |
| --- | --- | --- | --- |
| `IA_GATEWAY` | env do servidor | `desligado` até A3 validada | A3 |
| Provedor/modelo `ativo`, rotas `ativo` | banco (`ia_*`) | tudo `false` até confirmação + avaliação | A3/A4 |
| "Conectar minhas anotações com IA" | por usuária | desligada | Z3 |
| "Assistente de voz estendido" | por usuária | desligada | V5 |
| "Sugerir cards com IA" | por usuária | desligada | I4 |
| Opção B celular | decisão dela | não | I5 |

### 9.3 Pontos de publicação

Após A3 (desligado), A4 (ligar Cloudflare/Gemini; Groq depois), Z2, Z3 (só conta dela), V2+V3, V4, I2, I3, I4, V5, I5, A5. Fases sem publicação própria (V1, Z1, Z4, Z5) pegam carona na publicação seguinte.

### 9.4 Reversão (do mais rápido ao mais profundo) e ensaio obrigatório

1. Desligar a chave da usuária ou a rota no banco/admin → efeito imediato, sem deploy.
2. `IA_GATEWAY=desligado` + novo deploy → app volta ao caminho antigo (que também ignora `GEMINI_MODEL`).
3. Reverter os commits da fase com commit novo (nunca reescrever histórico).
4. Tabelas novas ficam dormentes. Nunca apagar sem pedido dela + backup.
5. Ensaio por fase (antes de publicar): abrir o banco novo com o código anterior; confirmar que o app antigo funciona; registrar no relatório. Em A3/A4, ensaiar o `desligado` com os três endpoints.

### 9.5 Monitoramento e condições de parada

- `ia_uso` por dia (requisições, tokens, neurons, fallbacks); painéis dos quatro provedores com gasto zero; falhas de sync visíveis na tela; contagem da suíte.
- Parar tudo e reverter na hora se: qualquer gasto > 0; qualquer perda ou alteração não aprovada de nota/card; qualquer dado de outra conta visível; sync quebrando após Z2/I2.
- `ia_uso` sem conteúdo; apagar registros com mais de 90 dias (A3).

---

## 10. Protocolo de trabalho por fase (o que a IA programadora faz)

1. **Explicar antes**: em português simples, o que vai mudar, arquivos que toca, risco e como desfazer. Esperar "autorizado".
2. **Executar só a fase autorizada**: nada fora da lista de arquivos da fase.
3. **Testar**: suíte completa + testes novos da fase; invariantes globais; separar verificado de informado.
4. **Apresentar**: relatório no formato abaixo + comandos para ela confirmar no terminal.
5. **Aguardar**: gerar o prompt de continuação completo da próxima fase e parar. Não começar a seguinte.

Formato do relatório:

```text
FASE: <id> — <nome>
Commit inicial / final:
Arquivos criados:
Arquivos alterados:
Testes novos (quantidade e nomes):
Resultados: build / vitest (antes → depois) / tsc app / tsc api
Invariantes conferidas (nota, card, isolamento, sigilo, celular):
O que NÃO mudou:
Riscos e pendências:
Como desfazer esta fase:
Próxima fase e prompt de continuação:
```

Comandos para ela rodar ao final (a IA lista, não presume resultado):

```text
npm run build
npx vitest run
npx tsc --noEmit
npx tsc -p tsconfig.api.json --noEmit
```

Regras de arquivo: UTF-8 sem BOM, LF, sem PowerShell para gravar, sem force-push, arquivos completos em partes pequenas.

---

## 11. Prompt padrão de fase (molde para o prompt de continuação)

A IA preenche este molde ao fim de cada fase, com tudo embutido para conversa nova:

```text
Projeto: revisa-flash (C:\Users\vande\revisa-flash), SPA React local-first (RxDB/Dexie + Supabase + Clerk), Vercel, Lovable.
Leia antes de tudo: 00_MAPA_TECNICO.md, 05_PLANO_IMPLEMENTACAO.md e o documento da etapa desta fase.
FASE AUTORIZADA: <id> — <objetivo em uma frase>
Commit atual conferido: <hash>. Se a main mudou, reconferir as partes afetadas antes de editar.
Estado anterior: <o que as fases anteriores já entregaram, em 3 a 5 linhas>
Arquivos permitidos nesta fase: <lista completa>
Proibido tocar: <lista da seção 4.2 + tudo fora da lista acima>
Regras: executar só esta fase; explicar o plano antes de editar e esperar "autorizado"; sem dependências novas; sem lint; UTF-8 sem BOM, LF, sem PowerShell; nunca reescrever histórico; nenhuma chave ou conteúdo em log; toda escrita nova só com clique da usuária; IA só pelo gateway, só gratuito, falhar fechado.
SQL (se houver): mostrar, pedir backup, ela roda, conferir, só depois publicar.
Testes obrigatórios: <famílias da seção 5.2 para esta fase> + invariantes da 5.1.
Critérios de aceitação: portão universal (05 §6.1) + específicos (05 §6.2).
Ao final: relatório no formato do 05 §10, listar os comandos (build, vitest, tsc app, tsc api), gerar o prompt completo da próxima fase e PARAR.
```

---

## 12. Decisões da dona do projeto (novas deste plano)

| Pergunta | Padrão se não responder |
| --- | --- |
| S1 (segurança) antes de A3, como trava dura? | Sim |
| Anexar à nota = acrescentar ao final pelo caminho de edição existente (C7)? | Sim; alternativa (bloco novo) só se ela pedir |
| `entender` + `entender_rico` num balde único de 120/dia, 8/min (C10)? | Sim |
| `sugerir_cards` reutiliza `api/conectar.ts` (C9)? | Sim |
| Antecipar `sw.js` para A1 (C11)? | Sim |
| V1+V2 e Z4+Z5 como pacotes opcionais? | Não; uma fase por vez, salvo pedido |
| A5 (tela de administração) por último e opcional? | Sim |
| Celular (opção B do `04`) | Não; decidir em I5 |

As decisões dos documentos 01–04 continuam valendo onde este plano não as altera.

---

## 13. Onde cada pedido desta etapa é atendido

| Pedido | Seções |
| --- | --- |
| 1. Ordem ideal de implementação | 2, 3 |
| 2. Dependências entre etapas | 2, 3 |
| 3. Arquivos a modificar | 4 |
| 4. Testes necessários | 5 |
| 5. Critérios de aceitação | 6 |
| 6. Riscos de incompatibilidade | 1, 7 |
| 7. Preservação das funcionalidades existentes | 0, 5.1, 8 |
| 8. Implantação gradual e reversão | 9 |
| Uma etapa por vez, explicar/testar/apresentar/aguardar | 0, 10, 11 |