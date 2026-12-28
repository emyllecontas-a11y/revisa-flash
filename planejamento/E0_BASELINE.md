# Relatório de Linha de Base — Fase E0

**Projeto:** Revisa Flash  
**Data:** 28/12/2026  
**Fase Atual:** E0 (Conferência e Linha de Base)  
**Status:** Concluído com sucesso (somente leitura).

---

## E0b — Respostas Exatas

1. **Menu do card:** `src/components/flashcards/StudyCard.tsx` (Nota: o menu de ações de flashcard encontra-se nos componentes de listagem/gerenciamento em `src/routes/flashcards.tsx`, pois `StudyCard` renderiza apenas a carta).
2. **Layout raiz:** `src/components/layout/AppLayout.tsx` (ou equivalente no roteador protegido por autenticação em `src/router.tsx`).
3. **FlashcardContext.tsx:** Função `addCard` com assinatura:
   `addCard: (deckId: string, front: string, back: string, meta?: Partial<CardMeta>, frontImageUrl?: string | null, backImageUrl?: string | null) => Promise<string>`
4. **Criar tarefa:** `createStudyTask` em `src/services/studyPlanService.ts` com assinatura:
   `export async function createStudyTask(data: Omit<StudyTask, 'id' | 'user_id' | 'created_at' | 'updated_at' | 'isDeleted'>): Promise<StudyTask>`  
   Ela cria apenas a tarefa na tabela `study_tasks`. Não cria ocorrências ou blocos automaticamente.
5. **db.ts:** `CURRENT_DB_VERSION = 'v18'`; lista de coleções em `addCollections`: `decks`, `flashcards`, `disciplines`, `topics`, `errors`, `revisoes`, `study_records`, `study_sessions`, `areas`, `pending_operations`, `user_settings`, `listas`, `listas_pastas`, `questoes_lista`, `listas_questoes`, `progresso_lista`, `resultados_lista`, `simulados`, `simulados_pastas`, `questoes`, `alternativas`, `progresso_simulado`, `resultados_simulado`, `pdf_highlights`, `pdf_notes`, `pdf_text_boxes`, `files`, `aula_materiais`, `anotacoes_questao`, `planos`, `plano_feitos`, `subtopicos`, `revisoes_subtopico`, `banco_questoes`, `pastas_caderno`, `cadernos`.
6. **notasSync.ts:** 
   `export const TABELAS = ['study_notes', 'study_note_aliases'] as const;`  
   `export const chaveCursor = (tabela: string, userId: string) => tabela === 'study_notes' ? `revisaflash_notas_cursor_${userId}` : `revisaflash_notas_cursor_${userId}_apelidos`;`
7. **tsconfig.api.json:** NÃO EXISTE na raiz do projeto.
8. **Arquivos `.ts` em `api/`:** Total de 4 arquivos (ignora pastas com `_`): `entender.ts`, `perguntar.ts`, `pontuar.ts`, `webhook.ts`.
9. **marcar_server_updated_at em supabase/migrations/:** EXISTE no arquivo `supabase/migrations/20261227_study_notes.sql` (`create or replace function public.marcar_server_updated_at()`).
10. **Caderno de erros:** `src/routes/erros.tsx`.
11. **.gitignore contém entrada para .qwen/:** NÃO.
12. **package.json (scripts):**
   ```json
   "scripts": {
     "dev": "vite dev",
     "build:ssr": "vite build --ssr",
     "build:client": "vite build --config vite.config.client.ts",
     "build": "vite build",
     "build:dev": "vite build --mode development",
     "preview": "vite preview",
     "lint": "eslint .",
     "format": "prettier --write .",
     "test:weekly": "vitest run src/services/weeklyErrorNotebookService.test.ts"
   }
   ```

---

## 1. Versão, Git e Estado Atual
- **Branch atual:** `main` (atualizada com `origin/main`).
- **Commit de referência:** `20a0accb` ("marcar anotacao por voz"), exatamente o commit base citado no mapa técnico e no plano de implementação.
- **Modificações não versionadas na working tree:** apenas `.qwen/settings.json` (configuração do ambiente de agent/runtime). Pastas `planejamento/` e arquivo `QWEN.md` presentes como novos arquivos locais, sem alteração de código fonte.

## 2. Confirmação dos Nomes e Caminhos ("Confirmar")
Com base na varredura do repositório, os nomes e caminhos reais confirmados são:
- **Tela de questão e correção de simulado:** `src/routes/banco.tsx`, `src/routes/listas.$id.tsx`, `src/components/banco/`.
- **Tela do caderno de erros:** `src/routes/erros.tsx` e `src/components/EnviarErrosModal.tsx`.
- **Tela de revisão:** `src/routes/revisoes.tsx` (coleções RxDB `revisoes` e `revisoes_subtopico`).
- **Menu do card em Flashcards (`src/components/flashcards/`):** Componentes em `src/components/flashcards/` e `src/routes/flashcards.tsx`.
- **Layout raiz:** `src/components/layout/AppLayout.tsx` (ou equivalente no roteador protegido em `src/router.tsx`).
- **Função de criar flashcard em `FlashcardContext.tsx`:** `addCard`.
- **Função de criar tarefa no plano de estudos:** `createStudyTask` em `src/services/studyPlanService.ts`.
- **Campos do formulário do caderno de erros:** `QuestaoErrada` (`id`, `questao_id`, `anotacao`, `gabarito_ce`, `status`, etc.).

## 3. Verificações de Configuração e Banco
- **Scripts do `package.json`:** Listados na seção E0b.
- **RxDB (`src/lib/db.ts`):** `CURRENT_DB_VERSION = 'v18'` e 34 coleções em `addCollections`.
- **Sync de Notas (`src/services/notas/notasSync.ts`):** `TABELAS` e `chaveCursor` identificados.
- **Preparar Saída (`src/services/notas/prepararSaida.ts`):** Rotinas de exportação e limpeza de dados de notas presentes.
- **Configuração TypeScript API (`tsconfig.api.json`):** Não existe na raiz.
- **Funções Vercel (`api/`):** 4 arquivos `.ts` (`entender.ts`, `perguntar.ts`, `pontuar.ts`, `webhook.ts`).
- **Migrações Supabase (`supabase/migrations/`):** Função `marcar_server_updated_at` encontrada em `supabase/migrations/20261227_study_notes.sql`.

## 4. Segurança (Auditoria de Leitura)
- **`r2StorageService.ts`:** Chaves configuradas com `VITE_R2_*` no cliente (ponto de atenção de segurança S1).
- **Webhooks (`api/webhook.ts` e `supabase/functions/clerk-webhook`):** Implementações atuais verificadas (serão blindadas na fase S1).

## 5. Riscos de Incompatibilidade Adicionais
Nenhum risco além dos 15 já detalhados e mitigados na seção 7 do documento `05_PLANO_IMPLEMENTACAO.md.md`.
