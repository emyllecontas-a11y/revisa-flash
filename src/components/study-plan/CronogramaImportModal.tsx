import React, { useEffect, useRef, useState } from "react";
import { Upload, FileSpreadsheet, Copy, Check, ArrowRight, ArrowLeft, X, AlertTriangle, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { montarPromptCronograma, nomesDisciplinasParaPrompt } from "@/services/cronogramaPrompt";
import { parseCronogramaExcel, validateCronograma, buildImportPreview, montarEntradasConteudo, resumirPeriodos, descreverContagem, type ValidationResult, type ImportPreview } from "@/services/cronogramaImporter";
import { gravarCronograma, chavesDosBlocosDoArquivo } from "@/services/cronogramaGravacao";
import { contarBlocosAntigos } from "@/services/studyPlanService";
import { localDateStr } from "@/utils/date";
import { formatarDataBR } from "@/services/cronogramaImporter";
import {
  carregarConteudoExistente,
  calcularConteudoNovo,
  criarConteudoSelecionado,
  normalizarNome,
  type ConteudoNovo,
  type SelecaoConteudo,
  type MapaIds,
} from "@/services/conteudoSugestaoService";

interface CronogramaImportModalProps {
  userId: string;
  isOpen: boolean;
  onClose: () => void;
  /** Se informado, a tela de conclusão mostra o botão "Abrir Cronograma de temas". */
  onVerTemas?: () => void;
}

/** Texto já pronto da tela "Importação concluída". */
interface ResultadoImportacao {
  resumoTemas: string;
  temPeriodos: boolean;
  tarefas: string;
  periodos: string;
  blocos: string;
  aulas: string | null;
  inicio: string | null;
  ajuste: string | null;
  conteudos: string | null;
}

const STEPS = ["Pegue o template", "Envie o Excel", "Preview e confirmar"];

export function CronogramaImportModal({ userId, isOpen, onClose, onVerTemas }: CronogramaImportModalProps) {
  const [step, setStep] = useState(0);
  const [file, setFile] = useState<File | null>(null);
  const [copied, setCopied] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [validatedData, setValidatedData] = useState<ValidationResult | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [concluido, setConcluido] = useState<ResultadoImportacao | null>(null);
  // Blocos de importações antigas que não estão na planilha nova (ex.: "Português - Teoria")
  const [blocosAntigos, setBlocosAntigos] = useState<{ total: number; nomes: string[] } | null>(null);
  const [encerrarAntigos, setEncerrarAntigos] = useState(true);

  // Novos estados para sugestão de criação de disciplinas/tópicos
  const [conteudoNovo, setConteudoNovo] = useState<ConteudoNovo | null>(null);
  const [selecaoConteudo, setSelecaoConteudo] = useState<SelecaoConteudo>({ disciplinas: [], topicos: [] });
  const [isLoadingConteudo, setIsLoadingConteudo] = useState(false);

  // Nomes das disciplinas do app para o "Copiar prompt de IA".
  // null = ainda lendo (ou a leitura falhou). Lidos ao abrir o modal, para a cópia ser
  // imediata no clique (no iPhone/Safari a cópia pode falhar se esperar o banco depois do clique).
  const [disciplinasPrompt, setDisciplinasPrompt] = useState<string[] | null>(null);
  const leituraDisciplinas = useRef<Promise<string[] | null> | null>(null);

  const lerDisciplinasPrompt = (): Promise<string[] | null> => {
    if (!leituraDisciplinas.current) {
      leituraDisciplinas.current = carregarConteudoExistente(userId)
        .then(({ disciplinas }) => {
          const nomes = nomesDisciplinasParaPrompt(disciplinas.map((d) => d.name));
          setDisciplinasPrompt(nomes);
          return nomes;
        })
        .catch((e) => {
          console.warn("Não foi possível ler as disciplinas para o prompt:", e);
          leituraDisciplinas.current = null; // tenta de novo no próximo clique
          return null;
        });
    }
    return leituraDisciplinas.current;
  };

  useEffect(() => {
    if (!isOpen) return;
    leituraDisciplinas.current = null; // relê ao abrir: as disciplinas podem ter mudado
    setDisciplinasPrompt(null);
    void lerDisciplinasPrompt();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, userId]);

  if (!isOpen) return null;

  const copyPrompt = async () => {
    // Já lidas: copia na hora. Senão, espera a leitura (ou copia sem a lista, se falhar).
    const nomes = disciplinasPrompt ?? (await lerDisciplinasPrompt());
    try {
      await navigator.clipboard.writeText(montarPromptCronograma(nomes ?? []));
      setCopied(true);
      if (nomes === null) {
        toast.warning("Prompt copiado, mas sem a lista das suas disciplinas (não consegui lê-las).");
      } else {
        toast.success("Prompt copiado!");
      }
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Não foi possível copiar o prompt");
    }
  };

  const pickFile = (f?: File | null) => {
    if (!f) return;
    if (!/\.(xlsx|xls)$/i.test(f.name)) {
      toast.error("Envie um arquivo .xlsx ou .xls");
      return;
    }
    setFile(f);
    // Arquivo novo: descarta a validação do arquivo anterior
    setValidatedData(null);
    setPreview(null);
    setBlocosAntigos(null);
    setConteudoNovo(null);
    setSelecaoConteudo({ disciplinas: [], topicos: [] });
  };

  const handleValidate = async () => {
    if (!file) {
      toast.error("Escolha um arquivo primeiro");
      return;
    }
    setIsProcessing(true);
    try {
      const parsed = await parseCronogramaExcel(file);
      if (parsed.errors.length > 0) {
        toast.error(`Erro na leitura: ${parsed.errors.join('; ')}`);
        setIsProcessing(false);
        return;
      }
      const validated = await validateCronograma(parsed, userId);
      setValidatedData(validated);
      const previewData = buildImportPreview(validated);
      setPreview(previewData);

      // Blocos antigos que continuariam valendo e aparecendo como "Atrasada"
      try {
        const chaves = chavesDosBlocosDoArquivo(validated.blocks);
        setBlocosAntigos(await contarBlocosAntigos(userId, chaves.tarefas, chaves.blocos));
      } catch (err) {
        console.warn('[CronogramaImportModal] Falha ao conferir blocos antigos:', err);
        setBlocosAntigos(null);
      }

      // Calcular conteúdos novos (disciplinas/tópicos que não existem)
      try {
        setIsLoadingConteudo(true);
        const { disciplinas, topicos } = await carregarConteudoExistente(userId);

        // Só a aba Temas pode propor disciplina/tópico novo.
        // A aba Rotina (Pausa, Almoço, Reforço, Fechamento...) nunca entra aqui.
        const entradas = montarEntradasConteudo(validated);

        const novo = calcularConteudoNovo(entradas, disciplinas, topicos);
        setConteudoNovo(novo);

        // Tudo começa DESMARCADO: nada é criado no seu app sem você marcar.
        setSelecaoConteudo({ disciplinas: [], topicos: [] });
      } catch (err) {
        // Se falhar, segue sem a seção de sugestão
        console.warn('[CronogramaImportModal] Falha ao calcular conteúdos novos:', err);
        setConteudoNovo(null);
      } finally {
        setIsLoadingConteudo(false);
      }

      if (validated.errors.length > 0) {
        toast.error("Há erros no arquivo. Veja a caixa vermelha no preview e corrija a planilha.");
      } else {
        toast.success("Validação concluída!");
      }
    } catch (err: any) {
      toast.error(`Erro ao validar: ${err.message}`);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleImport = async () => {
    if (!validatedData || !preview) {
      toast.error("Valide o arquivo primeiro");
      return;
    }
    setIsProcessing(true);
    try {
      // 0. Criar disciplinas e tópicos selecionados (se houver).
      // Chamado sempre: com seleção vazia ele só devolve o mapa do que já existe,
      // e esse mapa é usado para ligar a linha do tempo aos tópicos certos.
      const selecaoParaCriar: SelecaoConteudo = conteudoNovo ? selecaoConteudo : { disciplinas: [], topicos: [] };
      const mapaIds: MapaIds = await criarConteudoSelecionado(userId, selecaoParaCriar);
      const createdDisciplinas = mapaIds.criadas?.disciplinas ?? 0;
      const createdTopicos = mapaIds.criadas?.topicos ?? 0;

      // O mapa de tópicos usa a chave `${idDaDisciplina}::${tópicoNormalizado}`
      const buscarTopicoId = (disciplina: string, topico: string): string | undefined => {
        const discId = mapaIds.disciplinas.get(normalizarNome(disciplina));
        if (!discId) return undefined;
        return mapaIds.topicos.get(`${discId}::${normalizarNome(topico)}`);
      };

      // 1 a 3. Tarefas, linha do tempo e blocos da rotina (sem criar disciplina/tópico)
      const c = await gravarCronograma(validatedData, {
        userId,
        hoje: localDateStr(),
        buscarTopicoId,
        normalizarNome,
        encerrarBlocosAntigos: encerrarAntigos && (blocosAntigos?.total ?? 0) > 0,
      });

      const resumo = resumirPeriodos(validatedData.timelines);
      const conteudos =
        createdDisciplinas > 0 || createdTopicos > 0
          ? `${createdDisciplinas} ${createdDisciplinas === 1 ? "disciplina" : "disciplinas"} e ${createdTopicos} ${createdTopicos === 1 ? "tópico" : "tópicos"} criados`
          : null;

      setConcluido({
        resumoTemas: resumo.texto,
        temPeriodos: resumo.total > 0,
        tarefas: descreverContagem(c.tarefas.criadas, c.tarefas.atualizadas, c.tarefas.puladas, "f"),
        periodos: descreverContagem(c.periodos.criados, c.periodos.atualizados, c.periodos.pulados, "m"),
        blocos: descreverContagem(c.blocos.criados, c.blocos.atualizados, c.blocos.pulados, "m"),
        aulas:
          c.aulas.criadas + c.aulas.atualizadas + c.aulas.puladas > 0
            ? descreverContagem(c.aulas.criadas, c.aulas.atualizadas, c.aulas.puladas, "f")
            : null,
        inicio: validatedData.inicioDoPlano ? formatarDataBR(validatedData.inicioDoPlano) : null,
        ajuste:
          c.ajusteInicio && (c.ajusteInicio.blocosAjustados > 0 || c.ajusteInicio.blocosEncerrados > 0)
            ? `${c.ajusteInicio.blocosAjustados} bloco(s) passaram a valer só a partir do início; ${c.ajusteInicio.blocosEncerrados} bloco(s) antigo(s) encerrado(s)`
            : null,
        conteudos,
      });
      // Passo 3 = tela "Importação concluída" (o indicador de passos mostra tudo como feito).
      setStep(3);
      toast.success("Importação concluída!");
    } catch (err: any) {
      toast.error(`Erro ao importar: ${err.message}`);
    } finally {
      setIsProcessing(false);
    }
  };

  // Helpers para checkboxes da seção de conteúdos novos
  // (comparação por nome normalizado: "matemática" e "Matemática" são a mesma disciplina)
  const mesmoNome = (a: string, b: string) => normalizarNome(a) === normalizarNome(b);
  const ehDisciplinaNova = (nome: string) =>
    !!conteudoNovo?.disciplinasNovas.some(d => mesmoNome(d, nome));

  const toggleDisciplina = (nome: string) => {
    setSelecaoConteudo(prev => {
      const isSelected = prev.disciplinas.some(d => mesmoNome(d, nome));
      if (isSelected) {
        // Desmarcar disciplina desmarca os tópicos dela
        return {
          disciplinas: prev.disciplinas.filter(d => !mesmoNome(d, nome)),
          topicos: prev.topicos.filter(t => !mesmoNome(t.disciplina, nome)),
        };
      }
      // Marcar disciplina marca os tópicos novos dela
      const topicosDela = (conteudoNovo?.topicosNovos ?? []).filter(t => mesmoNome(t.disciplina, nome));
      const jaMarcados = new Set(prev.topicos.map(t => `${normalizarNome(t.disciplina)}::${normalizarNome(t.nome)}`));
      const acrescentar = topicosDela
        .filter(t => !jaMarcados.has(`${normalizarNome(t.disciplina)}::${normalizarNome(t.nome)}`))
        .map(t => ({ disciplina: t.disciplina, nome: t.nome }));
      return {
        disciplinas: [...prev.disciplinas, nome],
        topicos: [...prev.topicos, ...acrescentar],
      };
    });
  };

  const toggleTopico = (disciplina: string, nome: string) => {
    setSelecaoConteudo(prev => {
      const igual = (t: { disciplina: string; nome: string }) => mesmoNome(t.disciplina, disciplina) && mesmoNome(t.nome, nome);
      const isSelected = prev.topicos.some(igual);
      const novosTopicos = isSelected
        ? prev.topicos.filter(t => !igual(t))
        : [...prev.topicos, { disciplina, nome }];

      let novasDisciplinas = prev.disciplinas;
      if (!isSelected) {
        // Marcar tópico garante a disciplina marcada (se já existir, o serviço só reaproveita)
        if (!prev.disciplinas.some(d => mesmoNome(d, disciplina))) {
          novasDisciplinas = [...prev.disciplinas, disciplina];
        }
      } else {
        // Desmarcar o último tópico de uma disciplina NOVA desmarca a disciplina
        const restantes = novosTopicos.filter(t => mesmoNome(t.disciplina, disciplina));
        if (restantes.length === 0 && ehDisciplinaNova(disciplina)) {
          novasDisciplinas = novasDisciplinas.filter(d => !mesmoNome(d, disciplina));
        }
      }

      return { disciplinas: novasDisciplinas, topicos: novosTopicos };
    });
  };

  const isDisciplinaSelecionada = (nome: string) => selecaoConteudo.disciplinas.some(d => mesmoNome(d, nome));
  const isTopicoSelecionado = (disciplina: string, nome: string) =>
    selecaoConteudo.topicos.some(t => mesmoNome(t.disciplina, disciplina) && mesmoNome(t.nome, nome));

  const marcarTodos = () => {
    if (!conteudoNovo) return;
    setSelecaoConteudo({
      disciplinas: [...conteudoNovo.disciplinasNovas],
      topicos: conteudoNovo.topicosNovos.map(t => ({ disciplina: t.disciplina, nome: t.nome })),
    });
  };

  const desmarcarTodos = () => {
    setSelecaoConteudo({ disciplinas: [], topicos: [] });
  };

  const totalSelecionados = () => {
    if (!conteudoNovo) return { disciplinas: 0, topicos: 0 };
    return {
      // só conta disciplinas realmente novas (as que já existem só recebem tópicos)
      disciplinas: selecaoConteudo.disciplinas.filter(d => ehDisciplinaNova(d)).length,
      topicos: selecaoConteudo.topicos.length,
    };
  };

  const btn = "rf-button inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors";
  const primary = `${btn} bg-primary text-primary-foreground hover:opacity-90`;
  const outline = `${btn} border border-border hover:bg-muted`;

  return (
    <div className="rf-modal fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div className="rf-card w-full max-w-lg rounded-2xl bg-background p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-lg font-bold">Importar cronograma</h2>
          <button onClick={onClose} aria-label="Fechar" className="rounded-md p-1 hover:bg-muted">
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Stepper */}
        <div className="mb-6 flex items-center gap-2">
          {STEPS.map((label, i) => (
            <React.Fragment key={label}>
              <div className="flex items-center gap-2">
                <div className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${i <= step ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>
                  {i < step ? <Check className="h-4 w-4" /> : i + 1}
                </div>
                <span className={`hidden text-xs sm:inline ${i === step ? "font-semibold" : "text-muted-foreground"}`}>{label}</span>
              </div>
              {i < STEPS.length - 1 && <div className={`h-px flex-1 ${i < step ? "bg-primary" : "bg-border"}`} />}
            </React.Fragment>
          ))}
        </div>

        {step === 0 && (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Baixe o template e preencha manualmente, OU copie o prompt e cole no ChatGPT/Claude com seu cronograma.
            </p>
            <a href="/templates/cronograma-template.xlsx" target="_blank" rel="noopener noreferrer" download className={`${primary} w-full py-3 text-base`}>
              <FileSpreadsheet className="h-5 w-5" /> Baixar template Excel
            </a>
            <button onClick={copyPrompt} className={`${outline} w-full`}>
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} Copiar prompt de IA
            </button>
            <p className="text-center text-xs text-muted-foreground">
              {disciplinasPrompt === null
                ? "Lendo suas disciplinas…"
                : disciplinasPrompt.length === 0
                  ? "Você ainda não tem disciplinas cadastradas: o prompt vai sem lista."
                  : `O prompt inclui ${disciplinasPrompt.length === 1 ? "sua 1 disciplina" : `suas ${disciplinasPrompt.length} disciplinas`} e pede para a IA usar só esses nomes.`}
            </p>
            <div className="flex justify-end pt-2">
              <button onClick={() => setStep(1)} className={primary}>Próximo <ArrowRight className="h-4 w-4" /></button>
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-4">
            <label
              onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => { e.preventDefault(); setDragging(false); pickFile(e.dataTransfer.files?.[0]); }}
              className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-8 text-center transition-colors ${dragging ? "border-primary bg-primary/5" : "border-border hover:bg-muted/50"}`}
            >
              <Upload className="h-8 w-8 text-muted-foreground" />
              <span className="text-sm font-medium">{file ? file.name : "Arraste o Excel aqui ou clique para escolher"}</span>
              <span className="text-xs text-muted-foreground">.xlsx ou .xls</span>
              <input type="file" accept=".xlsx,.xls" className="hidden" onChange={(e) => pickFile(e.target.files?.[0])} />
            </label>
            <div className="flex justify-between">
              <button onClick={() => setStep(0)} className={outline}><ArrowLeft className="h-4 w-4" /> Voltar</button>
              <div className="flex gap-2">
                <button
                  onClick={handleValidate}
                  disabled={!file || isProcessing}
                  className={`${outline} disabled:opacity-50`}
                >
                  Validar
                </button>
                <button
                  onClick={() => setStep(2)}
                  disabled={!validatedData || isProcessing}
                  title={!validatedData ? "Valide o arquivo primeiro" : undefined}
                  className={`${primary} disabled:opacity-50`}
                >
                  Próximo <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-3">
              {preview ? (
                [
                  [String(preview.taskCount), "tarefas"],
                  [String(preview.periodCount), "períodos de temas"],
                  [String(preview.blockCount), "blocos semanais"],
                ].map(([n, l]) => (
                  <div key={l} className="rf-card rounded-xl border border-border p-3 text-center">
                    <div className="font-display text-xl font-bold">{n}</div>
                    <div className="text-xs text-muted-foreground">{l}</div>
                  </div>
                ))
              ) : (
                [
                  ["X", "tarefas"],
                  ["Y", "períodos de temas"],
                  ["Z", "blocos semanais"],
                ].map(([n, l]) => (
                  <div key={l} className="rf-card rounded-xl border border-border p-3 text-center">
                    <div className="font-display text-xl font-bold">{n}</div>
                    <div className="text-xs text-muted-foreground">{l}</div>
                  </div>
                ))
              )}
            </div>
            {preview && preview.periodCount > 0 && (
              <p className="text-sm text-muted-foreground">Temas: {preview.periodSummary}</p>
            )}
            {preview && preview.planStart && (
              <p className="text-sm text-muted-foreground">
                O plano começa em <strong>{formatarDataBR(preview.planStart)}</strong>: nada antes dessa data aparece como "Atrasada".
                {(preview.lessonCount ?? 0) > 0 && <> Aulas por dia na planilha: <strong>{preview.lessonCount}</strong>.</>}
              </p>
            )}
            {preview && (preview.lessonCount ?? 0) === 0 && (
              <p className="text-xs text-muted-foreground">
                Sem aba "Aulas" na planilha: o app mostra só o tema da semana de cada disciplina.
              </p>
            )}
            {blocosAntigos && blocosAntigos.total > 0 && (
              <div className="rounded-xl border border-amber-500/60 bg-amber-50 p-3 text-sm text-amber-950 dark:bg-amber-950/30 dark:text-amber-100">
                <p className="font-semibold">
                  Encontrei {blocosAntigos.total} bloco(s) de uma rotina antiga que não estão nesta planilha:
                </p>
                <p className="mt-1 text-xs">{blocosAntigos.nomes.join(" · ")}</p>
                <label className="mt-2 flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={encerrarAntigos}
                    onChange={(e) => setEncerrarAntigos(e.target.checked)}
                  />
                  <span>
                    Encerrar esses blocos antes do início do plano (recomendado: evita rotina duplicada). Nada é apagado
                    e o que você já marcou continua no histórico.
                  </span>
                </label>
              </div>
            )}
            {preview && preview.errors.length > 0 && (
              <div className="rounded-xl border-2 border-red-500 bg-red-50 p-3 text-red-900 dark:bg-red-950/40 dark:text-red-100" role="alert">
                <p className="mb-2 text-sm font-bold">
                  Corrija a planilha antes de importar ({preview.errors.length} erro{preview.errors.length > 1 ? "s" : ""})
                </p>
                {preview.errors.map((e, i) => (
                  <div key={i} className="mt-1 flex items-start gap-2 text-sm">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                    <span>{e}</span>
                  </div>
                ))}
              </div>
            )}

            {(preview && (preview.topicMissCount > 0 || preview.warnings.length > 0)) && (
              <div className="rounded-xl border border-border bg-muted/40 p-3">
                {preview.topicMissCount > 0 && (
                  <div className="flex items-start gap-2 text-sm">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                    <span>{preview.topicMissCount} tópico(s) não encontrados na aba Conteúdos → serão texto livre</span>
                  </div>
                )}
                {preview.warnings.length > 0 && preview.warnings.map((w, i) => (
                  <div key={i} className="flex items-start gap-2 text-sm mt-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                    <span>{w}</span>
                  </div>
                ))}
              </div>
            )}

            {/* Seção: Conteúdos novos para a aba Conteúdos */}
            {conteudoNovo && (conteudoNovo.disciplinasNovas.length > 0 || conteudoNovo.topicosNovos.length > 0) && (
              <div className="rounded-xl border border-border bg-muted/40 p-4">
                <div className="mb-3 rounded-lg border-2 border-amber-500 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-100" role="note">
                  <p className="font-bold">Atenção: nada aqui vem marcado.</p>
                  <p className="mt-1">
                    Marque só o que é conteúdo realmente novo. Cada item marcado CRIA uma disciplina ou tópico no seu app.
                    Se o nome é de algo que você já tem (com outro nome), não marque: volte e corrija o nome na planilha.
                    Sem marcar, o tema fica só como texto no cronograma.
                  </p>
                </div>
                {conteudoNovo.disciplinasRepetidas && conteudoNovo.disciplinasRepetidas.length > 0 && (
                  <div className="mb-3 flex items-start gap-2 rounded-lg border border-amber-500 p-2 text-sm">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                    <span>
                      Você tem mais de uma disciplina chamada {conteudoNovo.disciplinasRepetidas.map(n => `"${n}"`).join(", ")}.
                      O app usa a que tem mais tópicos.
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between mb-3">
                  <h4 className="font-medium text-foreground">Conteúdos novos para a aba Conteúdos</h4>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground">
                      {totalSelecionados().disciplinas} disciplinas e {totalSelecionados().topicos} tópicos selecionados
                    </span>
                    <button onClick={marcarTodos} className="text-xs text-primary hover:underline" disabled={isLoadingConteudo}>
                      Marcar todos
                    </button>
                    <button onClick={desmarcarTodos} className="text-xs text-primary hover:underline" disabled={isLoadingConteudo}>
                      Desmarcar todos
                    </button>
                  </div>
                </div>
                <div className="space-y-3 max-h-60 overflow-y-auto">
                  {/* Disciplinas novas, cada uma com seus tópicos novos */}
                  {conteudoNovo.disciplinasNovas.map((discNome) => {
                    const topicosDaDisc = conteudoNovo.topicosNovos.filter(t => mesmoNome(t.disciplina, discNome));
                    return (
                      <div key={discNome} className="space-y-2 pl-2 border-l-2 border-border">
                        <ItemConteudo
                          marcado={isDisciplinaSelecionada(discNome)}
                          onClick={() => toggleDisciplina(discNome)}
                          forte
                        >
                          {discNome} <span className="text-xs font-normal text-muted-foreground">(disciplina nova)</span>
                        </ItemConteudo>
                        {topicosDaDisc.length > 0 && (
                          <div className="space-y-1 ml-6">
                            {topicosDaDisc.map((tp) => (
                              <ItemConteudo
                                key={tp.nome}
                                marcado={isTopicoSelecionado(tp.disciplina, tp.nome)}
                                onClick={() => toggleTopico(tp.disciplina, tp.nome)}
                              >
                                {tp.nome}
                              </ItemConteudo>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {/* Tópicos novos em disciplinas que você já tem */}
                  {(() => {
                    const topicosEmExistentes = conteudoNovo.topicosNovos.filter(t => !ehDisciplinaNova(t.disciplina));
                    if (topicosEmExistentes.length === 0) return null;
                    return (
                      <div className="space-y-2 pl-2 border-l-2 border-border">
                        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                          Tópicos novos em disciplinas que você já tem
                        </p>
                        <div className="space-y-1 ml-1">
                          {topicosEmExistentes.map((tp) => (
                            <ItemConteudo
                              key={`${tp.disciplina}::${tp.nome}`}
                              marcado={isTopicoSelecionado(tp.disciplina, tp.nome)}
                              onClick={() => toggleTopico(tp.disciplina, tp.nome)}
                            >
                              {tp.nome} <span className="text-muted-foreground">({tp.disciplina})</span>
                            </ItemConteudo>
                          ))}
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>
            )}

            <div className="flex justify-between">
              <button onClick={() => setStep(1)} className={outline}><ArrowLeft className="h-4 w-4" /> Voltar</button>
              <button
                onClick={handleImport}
                disabled={isProcessing || (preview?.errors.length ?? 0) > 0}
                title={(preview?.errors.length ?? 0) > 0 ? "Corrija os erros da planilha primeiro" : undefined}
                className={`${primary} disabled:opacity-50`}
              >
                {isProcessing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                Importar tudo
              </button>
            </div>
          </div>
        )}

        {step === 3 && concluido && (
          <div className="space-y-4" role="status">
            <div className="flex items-center gap-2">
              <Check className="h-5 w-5 text-green-600" />
              <h3 className="font-display text-base font-bold">Importação concluída</h3>
            </div>
            <div className="space-y-2 rounded-xl border border-border bg-muted/40 p-3 text-sm">
              <p><span className="font-medium">Temas:</span> {concluido.resumoTemas}</p>
              <p><span className="font-medium">Períodos:</span> {concluido.periodos}</p>
              <p><span className="font-medium">Tarefas:</span> {concluido.tarefas}</p>
              <p><span className="font-medium">Blocos da rotina:</span> {concluido.blocos}</p>
              {concluido.inicio && <p><span className="font-medium">O plano começa em:</span> {concluido.inicio}</p>}
              {concluido.aulas && <p><span className="font-medium">Aulas por dia:</span> {concluido.aulas}</p>}
              {concluido.ajuste && <p><span className="font-medium">Ajuste do início:</span> {concluido.ajuste}</p>}
              {concluido.conteudos && <p><span className="font-medium">Conteúdos:</span> {concluido.conteudos}</p>}
            </div>
            <div className="flex justify-between gap-2 pt-2">
              <button onClick={onClose} className={outline}>Fechar</button>
              {onVerTemas && concluido.temPeriodos && (
                <button onClick={onVerTemas} className={primary}>
                  Abrir Cronograma de temas <ArrowRight className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/** Linha clicável com caixinha, usada na seção "Conteúdos novos". */
function ItemConteudo({
  marcado,
  onClick,
  forte = false,
  children,
}: {
  marcado: boolean;
  onClick: () => void;
  forte?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={marcado}
      onClick={onClick}
      className="flex w-full items-center gap-2 rounded-md px-1 py-0.5 text-left transition-colors hover:bg-muted/60"
    >
      <span
        className={`h-4 w-4 shrink-0 rounded ${forte ? 'border-2' : 'border'} flex items-center justify-center transition-colors`}
        style={{
          backgroundColor: marcado ? 'var(--primary)' : 'transparent',
          borderColor: marcado ? 'var(--primary)' : 'var(--border)',
          color: marcado ? 'var(--primary-foreground)' : 'transparent',
        }}
      >
        {marcado && <Check className="h-3 w-3" />}
      </span>
      <span className={`text-sm text-foreground ${forte ? 'font-medium' : ''}`}>{children}</span>
    </button>
  );
}