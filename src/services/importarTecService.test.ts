// src/services/importarTecService.test.ts
import JSZip from "jszip";
import { describe, expect, it, vi, beforeEach } from "vitest";

const importarQuestoesNoBanco = vi.fn();
const uploadImagemR2 = vi.fn();

vi.mock("./bancoQuestoesService", () => ({
  importarQuestoesNoBanco: (...args: unknown[]) => importarQuestoesNoBanco(...args),
}));
vi.mock("./r2StorageService", () => ({
  uploadImagemR2: (...args: unknown[]) => uploadImagemR2(...args),
}));

import { importarArquivoTec } from "./importarTecService";

async function montarZip(questoes: unknown[], imagens: string[]): Promise<File> {
  const zip = new JSZip();
  zip.file("questoes_tec.json", JSON.stringify(questoes));
  for (const nome of imagens) zip.file(`imagens/${nome}`, new Uint8Array([1, 2, 3]));
  const bytes = await zip.generateAsync({ type: "uint8array" });
  return bytes as unknown as File;
}

describe("importarArquivoTec — imagens do enunciado", () => {
  beforeEach(() => {
    importarQuestoesNoBanco.mockReset();
    uploadImagemR2.mockReset();
    importarQuestoesNoBanco.mockResolvedValue({ success: true, novas: 1, jaExistentes: 0, erros: 0 });
    uploadImagemR2.mockImplementation(
      async (_blob: unknown, nome: string) => `https://r2.exemplo/${nome}`,
    );
  });

  it("não duplica: imagem fica só no marcador e imagem_url vira null", async () => {
    const file = await montarZip(
      [
        {
          hash_dedup: "h1",
          enunciado: '<p>[IMAGEM: q17_enunciado1.png]</p><p>A charge trata-se de um texto</p>',
          comentario: null,
          imagem_url: "imagens/q17_enunciado1.png",
          __nome_imagem: "q17_enunciado1.png",
        },
      ],
      ["q17_enunciado1.png"],
    );

    const r = await importarArquivoTec(file, "user-1", () => {});
    expect(r.success).toBe(true);

    const salvas = importarQuestoesNoBanco.mock.calls[0][0];
    expect(salvas[0].enunciado).toContain("[IMAGEM: https://r2.exemplo/q17_enunciado1.png]");
    expect(salvas[0].imagem_url).toBeNull();
  });

  it("processa todos os marcadores do enunciado (caso Q43/Q47)", async () => {
    const file = await montarZip(
      [
        {
          hash_dedup: "h2",
          enunciado: "[IMAGEM: q43_enunciado1.png] texto [IMAGEM: q43_enunciado2.png]",
          comentario: null,
          imagem_url: "imagens/q43_enunciado1.png",
          __nome_imagem: "q43_enunciado1.png",
        },
      ],
      ["q43_enunciado1.png", "q43_enunciado2.png"],
    );

    await importarArquivoTec(file, "user-1", () => {});

    const salvas = importarQuestoesNoBanco.mock.calls[0][0];
    expect(uploadImagemR2).toHaveBeenCalledTimes(2);
    expect(salvas[0].enunciado).toContain("https://r2.exemplo/q43_enunciado1.png");
    expect(salvas[0].enunciado).toContain("https://r2.exemplo/q43_enunciado2.png");
    expect(salvas[0].enunciado).not.toMatch(/\[IMAGEM:\s*q43_/);
    expect(salvas[0].imagem_url).toBeNull();
  });

  it("questão sem imagem não é alterada", async () => {
    const file = await montarZip(
      [{ hash_dedup: "h3", enunciado: "<p>Sem imagem</p>", comentario: null, imagem_url: null }],
      [],
    );

    await importarArquivoTec(file, "user-1", () => {});

    const salvas = importarQuestoesNoBanco.mock.calls[0][0];
    expect(uploadImagemR2).not.toHaveBeenCalled();
    expect(salvas[0].enunciado).toBe("<p>Sem imagem</p>");
    expect(salvas[0].imagem_url).toBeNull();
  });
});
