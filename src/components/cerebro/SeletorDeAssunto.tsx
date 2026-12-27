import { useState } from "react";
import { BookOpen, FolderTree, Hash, LoaderCircle, Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

export interface OpcaoDeAssunto {
  id: string;
  nome: string;
  tipo: "disciplina" | "topico" | "subtopico";
  caminho: string;
}

export interface SeletorDeAssuntoProps {
  opcoes: OpcaoDeAssunto[];
  carregando: boolean;
  desabilitado: boolean;
  onEscolher: (id: string) => void;
}

const TIPOS = {
  disciplina: { rotulo: "Disciplina", Icone: BookOpen },
  topico: { rotulo: "Tópico", Icone: Hash },
  subtopico: { rotulo: "Subtópico", Icone: FolderTree },
};

export function SeletorDeAssunto({ opcoes, carregando, desabilitado, onEscolher }: SeletorDeAssuntoProps) {
  // Estado exclusivamente visual: nenhuma busca externa ou hook de dados.
  const [aberto, setAberto] = useState(false);

  return (
    <Popover modal={false} open={aberto && !desabilitado} onOpenChange={setAberto}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={desabilitado}
          className="h-7 gap-1 rounded-lg px-2 text-xs text-foreground/55 hover:bg-primary/10 hover:text-primary"
          aria-label="Adicionar assunto"
        >
          <Plus className="h-3 w-3" aria-hidden="true" />
          assunto
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[340px] overflow-hidden rounded-xl border-border bg-surface p-0 shadow-elevated">
        <Command label="Escolher assunto" className="bg-transparent">
          <CommandInput placeholder="Buscar assunto..." aria-label="Buscar assunto" disabled={carregando} />
          <CommandList aria-busy={carregando}>
            {carregando ? (
              <div className="flex items-center justify-center gap-2 px-4 py-8 text-xs text-foreground/55" role="status">
                <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
                Carregando assuntos...
              </div>
            ) : (
              <>
                <CommandEmpty>Nenhum assunto encontrado.</CommandEmpty>
                <CommandGroup heading="Assuntos">
                  {opcoes.map((opcao) => {
                    const { rotulo, Icone } = TIPOS[opcao.tipo];
                    return (
                      <CommandItem
                        key={opcao.id}
                        value={opcao.id}
                        keywords={[opcao.nome, opcao.caminho, rotulo]}
                        onSelect={() => {
                          onEscolher(opcao.id);
                          setAberto(false);
                        }}
                        className="cursor-pointer items-start gap-2.5 rounded-lg px-3 py-2.5 data-[selected=true]:bg-primary/10 data-[selected=true]:text-foreground"
                      >
                        <Icone className="mt-0.5 text-primary" aria-hidden="true" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-xs font-medium" title={opcao.nome}>{opcao.nome}</span>
                          <span className="mt-0.5 block truncate text-[10px] text-foreground/50" title={opcao.caminho}>
                            {opcao.caminho || rotulo}
                          </span>
                        </span>
                        <span className="shrink-0 text-[10px] text-foreground/45">{rotulo}</span>
                      </CommandItem>
                    );
                  })}
                </CommandGroup>
              </>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
