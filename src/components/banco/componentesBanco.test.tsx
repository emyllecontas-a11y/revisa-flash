// src/components/banco/componentesBanco.test.tsx
// Teste de "fumaça": os componentes montam e mostram o que deveriam.
// (Não clica em nada: isso só dá para conferir abrindo o app.)
import { describe, it, expect } from "vitest";
import { renderToString as renderizar } from "react-dom/server";

// O React separa textos vizinhos com <!-- -->; tiramos isso para comparar o texto real.
const renderToString = (el: Parameters<typeof renderizar>[0]) =>
  renderizar(el).replace(/<!-- -->/g, "");
import type { NoFiltro } from "@/utils/montarArvoreFiltro";
import { chaveDe } from "@/utils/filtroBanco";
import { ArvoreDisciplinas } from "@/components/banco/ArvoreDisciplinas";
import { ListaOpcoes } from "@/components/banco/ListaOpcoes";
import { PainelContagem } from "@/components/banco/PainelContagem";

const no = (nome: string, qtd: number, filhos: NoFiltro[] = []): NoFiltro => ({
  nome,
  qtd,
  filhos,
});
const arvore: NoFiltro[] = [
  no("SUS", 30, [no("Lei 8.080", 20), no("Lei 8.142", 10)]),
  no("Língua Portuguesa (Português)", 5),
];
const nada = () => {};

describe("ArvoreDisciplinas", () => {
  it("mostra disciplinas e assuntos (disciplinas abertas) com a contagem", () => {
    const html = renderToString(
      <ArvoreDisciplinas arvore={arvore} selecao={new Set()} onAlternar={nada} opcoesCarregadas />,
    );
    expect(html).toContain("SUS");
    expect(html).toContain("Lei 8.142");
    expect(html).toContain("(30)");
    expect(html).toContain("Língua Portuguesa (Português)");
  });
  it("disciplina marcada vem com a caixa marcada", () => {
    const html = renderToString(
      <ArvoreDisciplinas
        arvore={arvore}
        selecao={new Set([chaveDe(["SUS"])])}
        onAlternar={nada}
        opcoesCarregadas
      />,
    );
    expect((html.match(/checked=""/g) ?? []).length).toBe(3); // SUS + os 2 assuntos
  });
  it("árvore vazia mostra a mensagem certa", () => {
    const sem = renderToString(
      <ArvoreDisciplinas arvore={[]} selecao={new Set()} onAlternar={nada} opcoesCarregadas />,
    );
    expect(sem).toContain("Ainda não há questões no banco");
    const falhou = renderToString(
      <ArvoreDisciplinas
        arvore={[]}
        selecao={new Set()}
        onAlternar={nada}
        opcoesCarregadas={false}
      />,
    );
    expect(falhou).toContain("Não foi possível carregar");
  });
});

describe("ListaOpcoes", () => {
  it("mostra contagem 0 para opção marcada que ficou sem questões", () => {
    const html = renderToString(
      <ListaOpcoes
        opcoes={[
          { valor: "FGV", rotulo: "FGV", qtd: 0 },
          { valor: "Cebraspe", rotulo: "Cebraspe", qtd: 12 },
        ]}
        marcadas={["FGV"]}
        onAlternar={nada}
        vazio="vazio"
        carregando={false}
      />,
    );
    expect(html).toContain("(0)");
    expect(html).toContain("(12)");
    expect((html.match(/checked=""/g) ?? []).length).toBe(1);
  });
});

describe("PainelContagem", () => {
  const base = {
    chips: [{ id: "1", texto: "SUS › Lei 8.142", onRemover: nada }],
    ocultas: 0,
    carregando: false,
    erro: null,
    onTentarDeNovo: nada,
    quantidade: "20",
    setQuantidade: nada,
    onLimpar: nada,
    onAplicar: nada,
    onPraticar: nada,
    praticando: false,
  };
  it("mostra chips, total e botão Praticar habilitado", () => {
    const html = renderToString(<PainelContagem {...base} total={150} />);
    expect(html).toContain("Filtros ativos: 1");
    expect(html).toContain("SUS › Lei 8.142");
    expect(html).toContain("150 questões encontradas");
    expect(html).toMatch(/<button[^>]*>(?:(?!<\/button>).)*Praticar<\/button>/s);
    expect(html).not.toMatch(/disabled=""[^>]*>(?:(?!<\/button>).)*Praticar/s);
  });
  it("sem questões encontradas, Praticar fica desabilitado", () => {
    const html = renderToString(<PainelContagem {...base} total={0} />);
    expect(html).toContain("0 questões encontradas");
    expect(html).toMatch(/disabled=""[^>]*>(?:(?!<\/button>).)*Praticar/s);
  });
  it("avisa quando a quantidade pedida passa do total", () => {
    const html = renderToString(<PainelContagem {...base} total={7} quantidade="50" />);
    expect(html).toContain("Só há 7");
  });
});
