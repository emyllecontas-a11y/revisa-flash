// src/components/FiltroHierarquiaModal.tsx
import { useState } from "react";
import { createPortal } from "react-dom";
import { X, ChevronRight, FolderOpen, Search } from "lucide-react";
import type { NoFiltro } from "@/utils/montarArvoreFiltro";

interface Props {
  arvore: NoFiltro[];
  /** false = não foi possível buscar as opções no servidor. */
  opcoesCarregadas: boolean;
  fDisciplina: string;
  setFDisciplina: (v: string) => void;
  fMateria: string;
  setFMateria: (v: string) => void;
  fAssunto: string;
  setFAssunto: (v: string) => void;
  bancasDisponiveis: string[];
  fBanca: string;
  setFBanca: (v: string) => void;
  anosDisponiveis: number[];
  fAno: string;
  setFAno: (v: string) => void;
  onClose: () => void;
}

export function FiltroHierarquiaModal({
  arvore, opcoesCarregadas, fDisciplina, setFDisciplina, fMateria, setFMateria, fAssunto, setFAssunto,
  bancasDisponiveis, fBanca, setFBanca, anosDisponiveis, fAno, setFAno,
  onClose
}: Props) {
  const [materiaAtiva, setMateriaAtiva] = useState(fMateria);
  const [busca, setBusca] = useState("");

  // Disciplina que está sendo MOSTRADA. Só vira filtro quando a usuária clica.
  const noDisciplina = arvore.find(d => d.nome === fDisciplina) ?? arvore[0];
  const discAtual = noDisciplina?.nome ?? "";
  const materias = noDisciplina?.filhos ?? [];
  const topicos = materias.find(m => m.nome === materiaAtiva)?.filhos ?? [];

  // Lógica de Filtro de Busca
  const termoBusca = busca.trim().toLowerCase();
  
  const materiasFiltradas = materias.filter(m => 
    m.nome.toLowerCase().includes(termoBusca)
  );

  const topicosFiltrados = topicos.filter(t => 
    t.nome.toLowerCase().includes(termoBusca)
  );

  const handleSelecionarMateria = (m: string) => {
    setMateriaAtiva(m);
    setFDisciplina(discAtual);
    setFMateria(m);
    setFAssunto(""); 
  };

  const handleSelecionarTopico = (t: string) => {
    setFDisciplina(discAtual);
    setFMateria(materiaAtiva);
    setFAssunto(t);
  };

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm">
      <div className="w-full max-w-3xl h-[600px] max-h-[90vh] flex flex-col rounded-2xl border border-border bg-surface shadow-elevated overflow-hidden">
        
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-6 py-4 bg-surface-2">
          <div>
            <h3 className="text-lg font-bold font-display">Filtrar Questões</h3>
            <p className="text-xs text-foreground/60">Escolha a banca, o ano, e a matéria para filtrar.</p>
          </div>
          <button onClick={onClose} className="text-foreground/50 hover:text-foreground"><X className="h-5 w-5" /></button>
        </div>

        {/* Filtros Rápidos (Banca e Ano) */}
        <div className="flex gap-4 p-4 border-b border-border bg-surface">
          <div className="flex-1">
            <label className="text-[10px] font-medium uppercase tracking-wider text-foreground/45 block mb-1">Banca</label>
            <select value={fBanca} onChange={(e) => setFBanca(e.target.value)} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-primary">
              <option value="">Todas as bancas</option>
              {bancasDisponiveis.map(b => <option key={b} value={b}>{b}</option>)}
            </select>
          </div>
          <div className="flex-1">
            <label className="text-[10px] font-medium uppercase tracking-wider text-foreground/45 block mb-1">Ano</label>
            <select value={fAno} onChange={(e) => setFAno(e.target.value)} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-primary">
              <option value="">Todos os anos</option>
              {anosDisponiveis.map(a => <option key={a} value={String(a)}>{a}</option>)}
            </select>
          </div>
        </div>

        {/* Seletor de Disciplina */}
        {arvore.length > 0 && (
          <div className="flex gap-2 p-3 border-b border-border overflow-x-auto bg-background">
            {arvore.map(d => (
              <button
                key={d.nome}
                onClick={() => { setFDisciplina(d.nome); setFMateria(""); setFAssunto(""); setMateriaAtiva(""); }}
                className={["px-4 py-1.5 text-sm font-medium rounded-full transition-colors shrink-0", fDisciplina === d.nome ? "bg-primary text-primary-foreground" : discAtual === d.nome ? "bg-surface text-primary border border-primary" : "bg-surface text-foreground/60 border border-border hover:bg-surface-2"].join(" ")}
              >
                {d.nome} <span className="text-xs opacity-70">({d.qtd.toLocaleString("pt-BR")})</span>
              </button>
            ))}
          </div>
        )}

        {arvore.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center bg-background">
            <FolderOpen className="h-8 w-8 text-foreground/40" />
            <p className="text-sm text-foreground/60">
              {opcoesCarregadas
                ? "Ainda não há questões no banco. As disciplinas aparecem aqui assim que você importar."
                : "Não foi possível carregar as disciplinas. Confira a internet e abra a tela de novo."}
            </p>
          </div>
        ) : (
        // Corpo (duas colunas)
        <div className="flex flex-1 overflow-hidden">
          {/* Coluna Esquerda: Matérias */}
          <div className="w-1/2 border-r border-border flex flex-col bg-background">
            
            {/* NOVO: Barra de Busca */}
            <div className="p-3 border-b border-border bg-surface-2 shrink-0">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-foreground/40" />
                <input 
                  type="text" 
                  placeholder="Pesquisar por nome..." 
                  value={busca} 
                  onChange={(e) => setBusca(e.target.value)}
                  className="w-full rounded-lg border border-border bg-background pl-8 pr-3 py-1.5 text-xs text-foreground outline-none focus:border-primary placeholder:text-foreground/40"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3">
              <button
                onClick={() => { setFDisciplina(discAtual); setFMateria(""); setFAssunto(""); setMateriaAtiva(""); }}
                className={["w-full flex items-center justify-between px-4 py-3 rounded-xl text-sm font-medium transition-colors mb-1", fDisciplina && !fMateria ? "bg-primary/10 text-primary" : "hover:bg-surface-2 text-foreground/70"].join(" ")}
              >
                Todas as matérias
              </button>
              
              {materiasFiltradas.length === 0 && termoBusca !== "" ? (
                 <p className="text-xs text-center text-foreground/40 py-4">Nenhuma matéria encontrada.</p>
              ) : (
                materiasFiltradas.map(m => {
                  const isSelected = fMateria === m.nome && fDisciplina === discAtual;
                  const isActive = materiaAtiva === m.nome;
                  return (
                    <button
                      key={m.nome}
                      onClick={() => handleSelecionarMateria(m.nome)}
                      className={["w-full flex items-center justify-between px-4 py-3 rounded-xl text-sm font-medium transition-colors mb-1", isSelected ? "bg-primary/10 text-primary" : "hover:bg-surface-2 text-foreground/70"].join(" ")}
                    >
                      <span className="truncate pr-2 text-left" title={m.nome}>{m.nome}</span>
                      <span className="ml-auto mr-2 shrink-0 text-xs text-foreground/45">{m.qtd.toLocaleString("pt-BR")}</span>
                      <ChevronRight className={["h-4 w-4 shrink-0 transition-transform", isActive ? "text-primary" : "text-foreground/30"].join(" ")} />
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Coluna Direita: Tópicos */}
          <div className="w-1/2 overflow-y-auto bg-surface/30">
            <div className="p-3">
              {!materiaAtiva ? (
                <div className="flex flex-col items-center justify-center h-full text-foreground/40 mt-20">
                  <FolderOpen className="h-8 w-8 mb-2" />
                  <p className="text-sm">Selecione uma matéria ao lado</p>
                </div>
              ) : (
                <>
                  <button
                    onClick={() => setFAssunto("")}
                    className={["w-full flex items-center justify-between px-4 py-3 rounded-xl text-sm font-medium transition-colors mb-1", !fAssunto ? "bg-primary/10 text-primary" : "hover:bg-surface-2 text-foreground/70"].join(" ")}
                  >
                    Todos os tópicos (Matéria inteira)
                  </button>

                  {topicosFiltrados.length === 0 && termoBusca !== "" ? (
                    <p className="text-xs text-center text-foreground/40 py-4">Nenhum tópico encontrado.</p>
                  ) : (
                    topicosFiltrados.map(t => {
                      const isSelected = fAssunto === t.nome && fMateria === materiaAtiva;
                      return (
                        <button
                          key={t.nome}
                          onClick={() => handleSelecionarTopico(t.nome)}
                          className={["w-full flex items-center justify-between px-4 py-3 rounded-xl text-sm font-medium transition-colors mb-1 text-left", isSelected ? "bg-primary/10 text-primary" : "hover:bg-surface-2 text-foreground/70"].join(" ")}
                        >
                          <span className="truncate pr-2" title={t.nome}>{t.nome}</span>
                          <span className="shrink-0 text-xs text-foreground/45">{t.qtd.toLocaleString("pt-BR")}</span>
                        </button>
                      );
                    })
                  )}
                </>
              )}
            </div>
          </div>
        </div>

        )}

        {/* Footer */}
        <div className="border-t border-border p-4 px-6 flex items-center justify-between bg-surface-2">
          <div className="text-xs text-foreground/60 flex flex-wrap gap-2">
            {fBanca && <span className="bg-background px-2 py-1 rounded border border-border">{fBanca}</span>}
            {fAno && <span className="bg-background px-2 py-1 rounded border border-border">Ano: {fAno}</span>}
            {fMateria ? (
              <span>Filtrando por: <strong className="text-foreground">{fMateria}</strong> {fAssunto && <span>› <strong className="text-primary">{fAssunto}</strong></span>}</span>
            ) : (
              <span>{fDisciplina ? <>Filtrando por: <strong className="text-foreground">{fDisciplina}</strong> (todas as matérias)</> : "Nenhuma disciplina selecionada."}</span>
            )}
          </div>
          <button onClick={onClose} className="rounded-full bg-primary px-6 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90 shrink-0">
            Aplicar Filtro
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}