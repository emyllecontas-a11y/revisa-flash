// src/components/RegistrarEstudoModal.tsx
// Formulário ÚNICO de registro de estudo, usado no Início, no Calendário e em Sessões.

import { useEffect, useState } from "react";
import { X, Loader2 } from "lucide-react";
import { useStudy, type StudyType } from "@/contexts/StudyContext";
import { useToast } from "@/hooks/useToast";
import { getDb } from "@/lib/db";
import { listarSubtopicos } from "@/services/subtopicService";
import { localDateStr } from "@/utils/date";
import { CamposQuestoes, lerQuestoes } from "@/components/CamposQuestoes";

const campo = "w-full min-w-0 rounded-xl border border-input bg-muted px-3 py-2 text-sm";

interface Item { id: string; name: string }

function Rotulo({ texto, children }: { texto: string; children: React.ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className="mb-1 block text-xs font-medium text-foreground/70">{texto}</span>
      {children}
    </label>
  );
}

/** Monte este componente só quando for abrir: assim ele sempre começa em branco. */
export function RegistrarEstudoModal({ dataInicial, onClose }: { dataInicial?: string; onClose: () => void }) {
  const { addRecord, userId } = useStudy();
  const toast = useToast();

  const [tipo, setTipo] = useState<StudyType>("teorico");
  const [data, setData] = useState(dataInicial ?? localDateStr());
  const [horas, setHoras] = useState("1");
  const [minutos, setMinutos] = useState("0");
  const [disciplinas, setDisciplinas] = useState<Item[]>([]);
  const [disciplinaId, setDisciplinaId] = useState("");
  const [topicos, setTopicos] = useState<Item[]>([]);
  const [topicoId, setTopicoId] = useState("");
  const [subtopicos, setSubtopicos] = useState<Item[]>([]);
  const [subtopicoId, setSubtopicoId] = useState("");
  const [material, setMaterial] = useState("");
  const [feitas, setFeitas] = useState("");
  const [acertos, setAcertos] = useState("");
  const [obs, setObs] = useState("");
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (!userId) return;
    (async () => {
      const db = await getDb();
      const docs = await db.disciplines.find({ selector: { user_id: userId, isDeleted: { $ne: true } } }).exec();
      setDisciplinas(docs.map((d: any) => ({ id: d.id, name: d.name })).sort((a: Item, b: Item) => a.name.localeCompare(b.name)));
    })();
  }, [userId]);

  useEffect(() => {
    setTopicoId("");
    setTopicos([]);
    if (!disciplinaId || !userId) return;
    let cancelado = false;
    (async () => {
      const db = await getDb();
      const docs = await db.topics.find({ selector: { user_id: userId, discipline_id: disciplinaId, isDeleted: { $ne: true } } }).exec();
      const lista = docs.map((d: any) => d.toJSON()).sort((a: any, b: any) => (a.order || 0) - (b.order || 0));
      if (!cancelado) setTopicos(lista.map((t: any) => ({ id: t.id, name: t.name })));
    })();
    return () => { cancelado = true; };
  }, [disciplinaId, userId]);

  useEffect(() => {
    setSubtopicoId("");
    setSubtopicos([]);
    if (!topicoId || !userId) return;
    let cancelado = false;
    listarSubtopicos(topicoId, userId)
      .then((lista) => { if (!cancelado) setSubtopicos(lista); })
      .catch(() => {});
    return () => { cancelado = true; };
  }, [topicoId, userId]);

  const salvar = async () => {
    if (salvando) return;
    const disciplina = disciplinas.find((d) => d.id === disciplinaId);
    if (!disciplina) { toast.error("Escolha uma disciplina."); return; }

    const duracao = Math.max(0, parseInt(horas, 10) || 0) * 60 + Math.max(0, parseInt(minutos, 10) || 0);
    let questoes = {};
    if (tipo === "pratico") {
      const lidas = lerQuestoes(feitas, acertos);
      if (typeof lidas === "string") { toast.error(lidas); return; }
      questoes = lidas;
    }
    if (duracao <= 0 && !(tipo === "pratico" && Number(feitas) > 0)) {
      toast.error("Informe uma duração maior que zero.");
      return;
    }

    const topico = topicos.find((t) => t.id === topicoId);
    const sub = subtopicos.find((s) => s.id === subtopicoId);

    setSalvando(true);
    try {
      await addRecord({
        date: data,
        type: tipo,
        discipline: disciplina.name,
        topic: topico ? (sub ? `${topico.name} › ${sub.name}` : topico.name) : "",
        duration: duracao,
        observations: obs.trim() || undefined,
        ...(tipo === "teorico" ? { material: material.trim() || undefined } : questoes),
      });
      toast.success("Estudo registrado!");
      onClose();
    } catch (e) {
      console.error(e);
      toast.error("Não foi possível salvar o registro.");
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-background/80 p-4" onClick={() => !salvando && onClose()}>
      <div className="my-auto w-full max-w-md space-y-3 rounded-3xl rf-card p-6" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold">Registrar estudo</h2>
          <button type="button" onClick={onClose} disabled={salvando} aria-label="Fechar"><X className="h-5 w-5" /></button>
        </div>

        <div className="flex gap-2">
          {(["teorico", "pratico"] as StudyType[]).map((t) => (
            <button key={t} type="button" onClick={() => setTipo(t)} disabled={salvando}
              className={`flex-1 rounded-xl border px-3 py-2 text-sm ${tipo === t ? "border-primary bg-primary/10 font-semibold" : "border-input"}`}>
              {t === "teorico" ? "Teórico" : "Prático (questões)"}
            </button>
          ))}
        </div>

        <Rotulo texto="Data"><input type="date" className={campo} value={data} onChange={(e) => setData(e.target.value)} /></Rotulo>

        <Rotulo texto="Disciplina *">
          <select className={campo} value={disciplinaId} onChange={(e) => setDisciplinaId(e.target.value)}>
            <option value="">Selecione a disciplina</option>
            {disciplinas.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </Rotulo>

        <Rotulo texto="Tópico (opcional)">
          <select className={campo} value={topicoId} onChange={(e) => setTopicoId(e.target.value)} disabled={!disciplinaId}>
            <option value="">{disciplinaId ? "Sem tópico específico" : "Escolha uma disciplina"}</option>
            {topicos.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </Rotulo>

        {subtopicos.length > 0 && (
          <Rotulo texto="Subtópico (opcional)">
            <select className={campo} value={subtopicoId} onChange={(e) => setSubtopicoId(e.target.value)}>
              <option value="">Sem subtópico específico</option>
              {subtopicos.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </Rotulo>
        )}

        <div className="grid grid-cols-2 gap-2">
          <Rotulo texto="Horas"><input type="number" min="0" className={campo} value={horas} onChange={(e) => setHoras(e.target.value)} /></Rotulo>
          <Rotulo texto="Minutos"><input type="number" min="0" max="59" className={campo} value={minutos} onChange={(e) => setMinutos(e.target.value)} /></Rotulo>
        </div>

        {tipo === "teorico" ? (
          <Rotulo texto="Material consultado (opcional)"><input className={campo} value={material} onChange={(e) => setMaterial(e.target.value)} /></Rotulo>
        ) : (
          <CamposQuestoes feitas={feitas} acertos={acertos} onFeitas={setFeitas} onAcertos={setAcertos} />
        )}

        <Rotulo texto="Observações (opcional)"><textarea rows={3} className={campo} value={obs} onChange={(e) => setObs(e.target.value)} /></Rotulo>

        <div className="flex gap-2 pt-2">
          <button type="button" onClick={onClose} disabled={salvando} className="btn-ghost flex-1 py-2.5">Cancelar</button>
          <button type="button" onClick={salvar} disabled={salvando} className="btn-sun flex flex-1 items-center justify-center gap-2 py-2.5">
            {salvando && <Loader2 className="h-4 w-4 animate-spin" />} {salvando ? "Salvando…" : "Salvar"}
          </button>
        </div>
      </div>
    </div>
  );
}
