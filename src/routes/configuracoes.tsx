import { useSaidaDaConta } from "@/components/cerebro/useSaidaDaConta";
import { apagarNotasDoServidor, apagarNotasLocais, exportarNotas } from "@/services/notas/prepararSaida";
import { useState, useEffect, useCallback, useRef } from "react";
import { AppShell } from "@/components/app-shell";
import {
  Moon, Sun, Download, Trash2, LogOut,
  Upload, ChevronDown, Save, Loader2,
  Camera, HelpCircle, AlertTriangle, RefreshCw, Wrench, ShieldAlert
} from "lucide-react";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { PainelProvedoresIa } from "@/components/ia/PainelProvedoresIa";
import { ConsentimentoIa } from "@/components/cerebro/conexoes/ConsentimentoIa";
import { ConsentimentoCards } from "@/components/integracoes/ConsentimentoCards";
import { ChaveEstendido } from "@/components/assistente/ChaveEstendido";
import { useRecursosDesktop } from "@/hooks/useRecursosDesktop";
import { useAppUser } from "@/contexts/UserContext";
import { useClerk } from "@clerk/react";
import { getSupabaseWithToken } from "@/lib/supabaseClient";
import { limparCacheAulas } from "@/services/aulaService";
import { uid } from "@/utils/helpers";
import { getDb } from "@/lib/db";
import { useFlashcardContext } from "@/contexts/FlashcardContext";
import { useConfirm } from "@/components/ConfirmDialog";
import { UserAvatar } from "@/components/ui/UserAvatar";
import { SeletorAvatar } from "@/components/perfil/SeletorAvatar";
import { useToast } from "@/hooks/useToast";
import { countFailedOperations, retryFailedOperations } from "@/services/queueService";
import { repararVinculosListas, verificarIntegridadeListas } from "@/services/listaService";

const CARD_COLORS = [
  '#E8A87C',
  '#E0A5C0',
  '#D4A88E',
  '#E8A87C',
  '#E0A5C0',
  '#D9A57E',
];
const getCardColor = (i: number) => CARD_COLORS[i % CARD_COLORS.length];

export default function ConfigPage() {
  const confirmDialog = useConfirm();
  const desktop = useRecursosDesktop();
  const [tema, setTema] = useState<"escuro" | "claro">("escuro");
  const { user, isLoaded } = useAppUser();
  const { signOut } = useClerk();
  const { prepararSaida, dialogoSaida } = useSaidaDaConta();

  const {
    getUserSettings,
    updateUserSettings,
  } = useFlashcardContext();

  const [userId, setUserId] = useState<string | null>(null);
  const [userName, setUserName] = useState<string>("");
  const [userEmail, setUserEmail] = useState<string>("");
  const [nomeTemp, setNomeTemp] = useState<string>("");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [avatarTipo, setAvatarTipo] = useState<'foto' | 'avatar'>('foto');
  const [avatarId, setAvatarId] = useState<string | null>(null);

  const [mensagem, setMensagem] = useState("");
  const [mensagemTipo, setMensagemTipo] = useState<'success' | 'error' | 'warning' | 'info'>('info');
  const [uploading, setUploading] = useState(false);
  
  const [provaNome, setProvaNome] = useState<string>("Sua prova 2026");
  const [provaData, setProvaData] = useState<string>("2026-09-13");
  const [salvandoProva, setSalvandoProva] = useState(false);
  
  const [deletandoConta, setDeletandoConta] = useState(false);

  const [importando, setImportando] = useState(false);
  const [importPreview, setImportPreview] = useState<any[]>([]);
  const [showPreview, setShowPreview] = useState(false);
  const [importStats, setImportStats] = useState({ total: 0, importados: 0, ignorados: 0, erros: 0 });
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [backupMensagem, setBackupMensagem] = useState("");
  const [backupMensagemTipo, setBackupMensagemTipo] = useState<'success' | 'error' | 'warning' | 'info'>('info');
  const backupFileInputRef = useRef<HTMLInputElement>(null);

  const [flashcardSettings, setFlashcardSettings] = useState({
    daily_limit: 100,
    new_cards_per_day: 20,
    max_reviews_per_day: 200,
    leech_threshold: 5,
    show_new_first: false,
    learning_steps: [1, 10],
    graduating_interval: 1,
    easy_interval: 4,
    relearning_steps: [10],
    day_start: 4,
    show_next_review_time: false,
  });
  const [salvandoFlashcards, setSalvandoFlashcards] = useState(false);

  const toast = useToast();

  // Estado para operações com falha e reparo de listas
  const [failedOpsCount, setFailedOpsCount] = useState(0);
  const [reparando, setReparando] = useState(false);
  const [verificandoIntegridade, setVerificandoIntegridade] = useState(false);
  const [ultimaVerificacao, setUltimaVerificacao] = useState<string | null>(null);

  useEffect(() => {
    const loadUser = async () => {
      try {
        if (!isLoaded) return;
        const clerkUserId = user?.id || null;
        if (!clerkUserId) return;

        setUserId(clerkUserId);
        setUserEmail(user?.emailAddresses?.[0]?.emailAddress || '');
        const name = user?.fullName || user?.username || user?.emailAddresses?.[0]?.emailAddress?.split('@')[0] || 'Usuário';
        setUserName(name);
        setNomeTemp(name);

        try {
          const supabaseClient = await getSupabaseWithToken();
          const { data: profile, error } = await supabaseClient
            .from('profiles')
            .select('name, avatar_url, avatar_tipo, avatar_id, theme, prova_nome, prova_data')
            .eq('id', clerkUserId)
            .maybeSingle();

          if (error) { console.warn('Erro ao carregar perfil:', error); return; }

          if (profile) {
            if (profile.name) { setUserName(profile.name); setNomeTemp(profile.name); }
            if (profile.avatar_url) setAvatarUrl(profile.avatar_url);
            if (profile.avatar_tipo) setAvatarTipo(profile.avatar_tipo as 'foto' | 'avatar');
            if (profile.avatar_id) setAvatarId(profile.avatar_id);
            
            if (profile.theme) {
              const t = profile.theme === 'claro' ? 'claro' : 'escuro';
              setTema(t);
              localStorage.setItem('tema', t);
              aplicarTema(t);
            }
            if (profile.prova_nome) setProvaNome(profile.prova_nome);
            if (profile.prova_data) setProvaData(profile.prova_data);
          }
        } catch (offlineError) {
          console.warn('Offline: usando dados do localStorage para perfil');
        }
      } catch (e) {
        console.warn('Erro ao carregar usuário:', e);
      }
    };
    loadUser();
  }, [user, isLoaded]);

  useEffect(() => {
    const loadFlashcardSettings = async () => {
      try {
        const settings = await getUserSettings();
        setFlashcardSettings({
          daily_limit: settings.daily_limit,
          new_cards_per_day: settings.new_cards_per_day,
          max_reviews_per_day: settings.max_reviews_per_day,
          leech_threshold: settings.leech_threshold,
          show_new_first: settings.show_new_first,
          learning_steps: settings.learning_steps || [1, 10],
          graduating_interval: settings.graduating_interval,
          easy_interval: settings.easy_interval,
          relearning_steps: settings.relearning_steps || [10],
          day_start: settings.day_start,
          show_next_review_time: settings.show_next_review_time,
        });
      } catch (error) {
        console.warn('Erro ao carregar configurações de flashcards:', error);
      }
    };
    if (userId) loadFlashcardSettings();
  }, [userId]);

  // Verificar operações com falha ao carregar e a cada 30s
  useEffect(() => {
    if (!userId) return;

    const checkFailedOps = async () => {
      try {
        const count = await countFailedOperations();
        setFailedOpsCount(count);
      } catch (e) {
        console.warn('Erro ao verificar operações com falha:', e);
      }
    };

    checkFailedOps();
    const interval = setInterval(checkFailedOps, 30000);
    return () => clearInterval(interval);
  }, [userId]);

  // Listener para alerta de integridade vindo do sync
  useEffect(() => {
    const handleIntegrityAlert = (event: CustomEvent) => {
      if (event.detail?.userId === userId) {
        toast.warning('⚠️ Vínculos dessincronizados detectados', {
          description: event.detail.message,
          duration: 8000,
        });
        // Atualizar contagem de falhas também
        countFailedOperations().then(setFailedOpsCount);
      }
    };

    window.addEventListener('revisaflash:integrity-alert', handleIntegrityAlert as EventListener);
    return () => window.removeEventListener('revisaflash:integrity-alert', handleIntegrityAlert as EventListener);
  }, [userId, toast]);

  useEffect(() => {
    const temaSalvo = localStorage.getItem('tema');
    if (temaSalvo === 'claro' || temaSalvo === 'escuro') {
      setTema(temaSalvo);
      aplicarTema(temaSalvo);
    } else {
      aplicarTema('escuro');
    }
  }, []);

  const aplicarTema = (tema: 'escuro' | 'claro') => {
    const root = document.documentElement;
    root.classList.remove('tema-escuro', 'tema-claro', 'light', 'dark');
    if (tema === 'claro') {
      root.classList.add('light', 'tema-claro');
      document.body.classList.add('tema-claro');
      document.body.classList.remove('tema-escuro');
    } else {
      root.classList.add('dark', 'tema-escuro');
      document.body.classList.add('tema-escuro');
      document.body.classList.remove('tema-claro');
    }
  };

  const handleTemaChange = async (novoTema: 'escuro' | 'claro') => {
    setTema(novoTema);
    localStorage.setItem('tema', novoTema);
    aplicarTema(novoTema);
    if (userId) {
      try {
        const supabaseClient = await getSupabaseWithToken();
        await supabaseClient.from('profiles').upsert({ id: userId, theme: novoTema, updated_at: new Date().toISOString() }).select();
      } catch (error) {
        console.warn('Offline: tema salvo apenas localmente');
      }
    }
  };

  const handleSaveProva = useCallback(async () => {
    if (!userId) { setMensagem("❌ Usuário não autenticado."); setMensagemTipo('error'); return; }
    if (!provaNome.trim()) { setMensagem("⚠️ Digite o nome da prova."); setMensagemTipo('warning'); return; }
    setSalvandoProva(true);
    try {
      const supabaseClient = await getSupabaseWithToken();
      const { error } = await supabaseClient.from('profiles').upsert({
        id: userId, prova_nome: provaNome.trim(), prova_data: provaData, updated_at: new Date().toISOString()
      }).select();
      if (error) throw error;
      setMensagem("✅ Plano de estudos atualizado com sucesso!");
      setMensagemTipo('success');
      setTimeout(() => setMensagem(""), 4000);
    } catch (error: any) {
      console.warn('Offline: plano de estudos salvo apenas localmente');
      setMensagem("✅ Plano salvo localmente (será sincronizado quando online)");
      setMensagemTipo('info');
      localStorage.setItem('offline_prova_nome', provaNome);
      localStorage.setItem('offline_prova_data', provaData);
    } finally {
      setSalvandoProva(false);
    }
  }, [userId, provaNome, provaData]);

  const handleUploadAvatar = useCallback(async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || !userId) {
      setMensagem('⚠️ Nenhum arquivo selecionado ou usuário não autenticado.');
      setMensagemTipo('error');
      return;
    }
    if (!file.type.startsWith('image/')) {
      setMensagem('⚠️ Selecione uma imagem válida (PNG, JPG).');
      setMensagemTipo('error');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setMensagem('⚠️ A imagem deve ter no máximo 2MB.');
      setMensagemTipo('error');
      return;
    }
    setUploading(true);
    setMensagem('');
    try {
      const fileExt = file.name.split('.').pop();
      const fileName = `${userId}/${Date.now()}.${fileExt}`;
      const supabaseClient = await getSupabaseWithToken();
      const { error: uploadError } = await supabaseClient.storage.from('avatars').upload(fileName, file, { cacheControl: '3600', upsert: true });
      if (uploadError) throw uploadError;
      const { data: urlData } = supabaseClient.storage.from('avatars').getPublicUrl(fileName);
      const avatarUrl = urlData.publicUrl;
      
      const { error: updateError } = await supabaseClient.from('profiles').upsert({ 
        id: userId, 
        avatar_url: avatarUrl, 
        avatar_tipo: 'foto', 
        updated_at: new Date().toISOString() 
      }).select();
      
      if (updateError) throw updateError;
      setAvatarUrl(avatarUrl);
      setAvatarTipo('foto');
      setMensagem('✅ Foto de perfil atualizada com sucesso!');
      setMensagemTipo('success');
      setTimeout(() => window.location.reload(), 1500);
    } catch (error: any) {
      console.error('Erro ao fazer upload:', error);
      setMensagem('❌ Erro ao fazer upload: ' + (error.message || 'Erro desconhecido'));
      setMensagemTipo('error');
    } finally {
      setUploading(false);
      event.target.value = '';
    }
  }, [userId]);

  const handleUpdateName = useCallback(async (nome: string) => {
    if (!userId || !nome.trim()) return;
    try {
      const supabaseClient = await getSupabaseWithToken();
      const { error } = await supabaseClient.from('profiles').upsert({ id: userId, name: nome.trim(), updated_at: new Date().toISOString() }).select();
      if (error) throw error;
      setUserName(nome.trim());
      setMensagem('✅ Nome atualizado com sucesso!');
      setMensagemTipo('success');
      setTimeout(() => setMensagem(''), 3000);
    } catch (error: any) {
      console.warn('Offline: nome salvo apenas localmente');
      setUserName(nome.trim());
      setMensagem('✅ Nome salvo localmente (sincronizará quando online)');
      setMensagemTipo('info');
      localStorage.setItem('offline_user_name', nome.trim());
    }
  }, [userId]);

  const handleSalvarNome = () => {
    if (!nomeTemp.trim() || nomeTemp.trim() === userName) return;
    handleUpdateName(nomeTemp);
  };

  const importarAnki = useCallback(async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setImportando(true);
    setMensagem("");
    setImportPreview([]);
    setImportStats({ total: 0, importados: 0, ignorados: 0, erros: 0 });
    try {
      const text = await file.text();
      const linhas = text.split('\n').filter(line => line.trim() !== '');
      let separador = '\t';
      const primeiraLinha = linhas[0] || '';
      if (primeiraLinha.includes('\t')) separador = '\t';
      else if (primeiraLinha.includes(';')) separador = ';';
      else if (primeiraLinha.includes(',')) separador = ',';

      const cards = linhas.map(line => {
        const parts = line.split(separador);
        if (parts.length >= 2) return { front: parts[0].trim(), back: parts.slice(1).join(separador).trim() };
        return null;
      }).filter((card): card is { front: string; back: string } => card !== null && card.front !== '' && card.back !== '');

      if (cards.length === 0) {
        setMensagem("❌ Nenhum flashcard válido encontrado. Verifique o formato (pergunta\tresposta)");
        setMensagemTipo('error');
        setImportando(false);
        return;
      }

      setImportPreview(cards.slice(0, 10));
      setShowPreview(true);
      setImportStats({ total: cards.length, importados: 0, ignorados: 0, erros: 0 });

      const ok = await confirmDialog({
        title: `Importar ${cards.length} flashcards?`,
        description: `Primeiro: "${cards[0].front}" → "${cards[0].back}"`,
        confirmText: "Importar",
        cancelText: "Cancelar",
      });

      if (!ok) {
        setImportando(false);
        setShowPreview(false);
        return;
      }

      if (!userId) {
        setMensagem("❌ Usuário não autenticado. Faça login para importar.");
        setMensagemTipo('error');
        setImportando(false);
        return;
      }

      const now = new Date().toISOString();
      const deckName = `Anki Import ${new Date().toLocaleDateString('pt-BR')}`;
      const db = await getDb();
      const deckId = uid();
      await db.decks.insert({
        id: deckId, name: deckName,
        description: `Importado do Anki em ${new Date().toLocaleDateString('pt-BR')}`,
        user_id: userId, createdAt: now, color: '#FE7802', deletedAt: null
      });

      let importados = 0;
      let erros = 0;
      for (const card of cards) {
        try {
          const cardId = uid();
          await db.flashcards.insert({
            id: cardId, deck_id: deckId, user_id: userId,
            front: card.front, back: card.back,
            difficulty: 5.0, stability: 1.0, retrievability: 0.9,
            dueDate: now, reps: 0, lapses: 0, lastReview: null,
            state: 0, elapsed_days: 0, scheduled_days: 1,
            createdAt: now, updatedAt: now
          });
          importados++;
        } catch (error) { erros++; console.error('Erro ao importar card:', error); }
      }

      setImportStats({ total: cards.length, importados, ignorados: 0, erros });
      setMensagem(`✅ Importação concluída! ${importados} importados, ${erros} erros.`);
      setMensagemTipo('success');
    } catch (error: any) {
      console.error('Erro ao importar:', error);
      setMensagem("❌ Erro ao importar: " + (error.message || 'Erro desconhecido'));
      setMensagemTipo('error');
    } finally {
      setImportando(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }, [userId, confirmDialog]);

  const exportarBackup = useCallback(async () => {
    try {
      const notas = user?.id ? await exportarNotas(user.id) : {};
      const backup = {
        version: "1.0.0",
        data: new Date().toISOString(),
        dados: {
          disciplines: JSON.parse(localStorage.getItem('eot_disciplines') || '[]'),
          errors: JSON.parse(localStorage.getItem('eot_errors') || '[]'),
          flashcards: JSON.parse(localStorage.getItem('eot_flashcards') || '[]'),
          revisoes: JSON.parse(localStorage.getItem('eot_revisoes_conteudo') || '[]'),
          studyHistory: JSON.parse(localStorage.getItem('eot_study_history') || '{}'),
          decks: JSON.parse(localStorage.getItem('eot_decks') || '[]'),
          ...notas
        }
      };
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `backup-${new Date().toISOString().split("T")[0]}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setBackupMensagem("✅ Backup exportado com sucesso!");
      setBackupMensagemTipo('success');
      setTimeout(() => setBackupMensagem(""), 3000);
    } catch (error: any) {
      setBackupMensagem("❌ Erro ao exportar: " + (error.message || 'Erro desconhecido'));
      setBackupMensagemTipo('error');
    }
  }, [user?.id]);

  const importarBackup = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const backup = JSON.parse(e.target?.result as string);
        if (backup.dados) {
          if (backup.dados.disciplines) localStorage.setItem('eot_disciplines', JSON.stringify(backup.dados.disciplines));
          if (backup.dados.errors) localStorage.setItem('eot_errors', JSON.stringify(backup.dados.errors));
          if (backup.dados.flashcards) localStorage.setItem('eot_flashcards', JSON.stringify(backup.dados.flashcards));
          if (backup.dados.revisoes) localStorage.setItem('eot_revisoes_conteudo', JSON.stringify(backup.dados.revisoes));
          if (backup.dados.studyHistory) localStorage.setItem('eot_study_history', JSON.stringify(backup.dados.studyHistory));
          if (backup.dados.decks) localStorage.setItem('eot_decks', JSON.stringify(backup.dados.decks));
          setBackupMensagem(`✅ Backup restaurado com sucesso! (${backup.dados.flashcards?.length || 0} flashcards)`);
          setBackupMensagemTipo('success');
          setTimeout(() => window.location.reload(), 1500);
        } else {
          setBackupMensagem("❌ Arquivo de backup inválido");
          setBackupMensagemTipo('error');
        }
      } catch (error: any) {
        setBackupMensagem("❌ Erro ao ler o arquivo: " + (error.message || 'Formato inválido'));
        setBackupMensagemTipo('error');
      }
    };
    reader.readAsText(file);
    event.target.value = "";
  }, []);

  const handleLogout = useCallback(async () => {
    const ok = await confirmDialog({
      title: "Sair da conta?",
      description: "Você será redirecionado para a tela de login.",
      confirmText: "Sair",
      cancelText: "Cancelar",
      destructive: true,
    });
    if (!ok) return;
    if (!(await prepararSaida(user?.id))) return;
    try {
      await signOut();
      if (user?.id) limparCacheAulas(user.id);
      localStorage.removeItem('revisaflash_user_id');
      window.location.href = '/login';
    } catch (error) {
      console.error("Erro ao fazer logout:", error);
      if (user?.id) limparCacheAulas(user.id);
      localStorage.removeItem('revisaflash_user_id');
      window.location.href = '/login';
    }
  }, [signOut, confirmDialog, user?.id]);

  const reabrirTour = useCallback(async () => {
    if (!user?.id) return;
    const ok = await confirmDialog({
      title: "Reabrir o tour guiado?",
      description: "O Tour com a Lumi será aberto novamente a partir da tela inicial.",
      confirmText: "Reabrir",
      cancelText: "Cancelar",
    });
    if (!ok) return;
    
    localStorage.removeItem(`tour_completed_${user.id}`);
    localStorage.setItem('tour_active', 'true');
    localStorage.setItem('tour_step', '0');
    
    window.location.href = '/'; 
  }, [user, confirmDialog]);

  const handleDeleteAccount = useCallback(async () => {
    if (!userId) { setMensagem("❌ Usuário não autenticado."); setMensagemTipo('error'); return; }
    const ok = await confirmDialog({
      title: "Excluir sua conta?",
      description: "Essa ação é irreversível. Você será redirecionado para o Clerk para confirmar a exclusão.",
      confirmText: "Excluir conta",
      cancelText: "Cancelar",
      destructive: true,
    });
    if (!ok) return;
    setDeletandoConta(true);
    setMensagem("");
    try {
      if (await apagarNotasDoServidor(userId)) {
        await apagarNotasLocais(userId, { contaExcluida: true });
      } else {
        const continuar = await confirmDialog({
          title: "Anotações não apagadas",
          description: "Não consegui apagar as anotações no servidor. Continuar a exclusão mesmo assim?",
          confirmText: "Continuar",
          cancelText: "Cancelar",
          destructive: true,
        });
        if (!continuar) return;
      }

      try {
        const supabaseClient = await getSupabaseWithToken();
        await supabaseClient.from('profiles').upsert({ id: userId, deleted_at: new Date().toISOString(), updated_at: new Date().toISOString() }).select();
      } catch (offlineError) { console.warn('Offline: não foi possível marcar exclusão no Supabase'); }

      const keysToRemove = [
        'revisaflash_user_id', 'revisaflash_user_name', 'eot_decks', 'eot_flashcards',
        'eot_errors', 'eot_disciplines', 'eot_revisoes_conteudo', 'eot_study_history',
        'dashboard_checklist', 'eot_deck_metas', 'eot_card_metas',
        `tour_completed_${userId}`, 'onboarding_completed'
      ];
      keysToRemove.forEach(key => localStorage.removeItem(key));

      window.open('https://dashboard.clerk.com/users', '_blank');
      await signOut();
      if (user?.id) limparCacheAulas(user.id);
      setMensagem("📋 Redirecionado para o Clerk. Exclua seu usuário manualmente.");
      setMensagemTipo('info');
      setTimeout(() => { window.location.href = '/login'; }, 3000);
    } catch (error: any) {
      console.error("❌ Erro ao excluir conta:", error);
      setMensagem("❌ Erro ao excluir conta. Tente novamente.");
      setMensagemTipo('error');
    } finally {
      setDeletandoConta(false);
    }
  }, [userId, signOut, confirmDialog]);

  const handleSaveFlashcardSettings = useCallback(async () => {
    if (flashcardSettings.daily_limit < 1) { setMensagem("⚠️ O limite diário deve ser pelo menos 1."); setMensagemTipo('warning'); return; }
    if (flashcardSettings.new_cards_per_day < 0) { setMensagem("⚠️ O número de novos cards não pode ser negativo."); setMensagemTipo('warning'); return; }
    if (flashcardSettings.max_reviews_per_day < 0) { setMensagem("⚠️ O número de revisões não pode ser negativo."); setMensagemTipo('warning'); return; }
    if (flashcardSettings.leech_threshold < 1) { setMensagem("⚠️ O limiar de sanguessuga deve ser pelo menos 1."); setMensagemTipo('warning'); return; }

    setSalvandoFlashcards(true);
    try {
      const result = await updateUserSettings({
        daily_limit: flashcardSettings.daily_limit,
        new_cards_per_day: flashcardSettings.new_cards_per_day,
        max_reviews_per_day: flashcardSettings.max_reviews_per_day,
        leech_threshold: flashcardSettings.leech_threshold,
        show_new_first: flashcardSettings.show_new_first,
        learning_steps: flashcardSettings.learning_steps,
        graduating_interval: flashcardSettings.graduating_interval,
        easy_interval: flashcardSettings.easy_interval,
        relearning_steps: flashcardSettings.relearning_steps,
        day_start: flashcardSettings.day_start,
        show_next_review_time: flashcardSettings.show_next_review_time,
      });
      
      if (result.synced) {
        setMensagem("✅ Configurações salvas e sincronizadas com a nuvem!");
        setMensagemTipo('success');
      } else {
        setMensagem("✅ Configurações salvas neste aparelho! (Sincronizará quando houver conexão).");
        setMensagemTipo('info');
      }
      setTimeout(() => setMensagem(""), 4000);
    } catch (error: any) {
      console.error("Erro ao salvar configurações de flashcards:", error);
      setMensagem("❌ Erro ao salvar: " + (error.message || 'Tente novamente.'));
      setMensagemTipo('error');
    } finally {
      setSalvandoFlashcards(false);
    }
  }, [flashcardSettings, updateUserSettings]);

  // 🔧 Reparar vínculos de listas
  const handleRepararListas = useCallback(async () => {
    if (!userId) { toast.error('Usuário não autenticado'); return; }
    if (reparando) return;

    setReparando(true);
    try {
      toast.info('🔧 Reparando vínculos de listas...', { duration: 5000 });
      const result = await repararVinculosListas(userId);

      if (result.success && result.summary) {
        const { questoesEnviadas, vinculosEnviados, listasProcessadas } = result.summary;
        toast.success('✅ Reparo concluído', {
          description: `${listasProcessadas} listas, ${questoesEnviadas} questões, ${vinculosEnviados} vínculos enviados.`,
          duration: 6000,
        });
        // Verificar integridade após reparo
        const integrity = await verificarIntegridadeListas(userId);
        if (integrity.success && integrity.detalhes) {
          setUltimaVerificacao(new Date().toLocaleTimeString('pt-BR'));
        }
      } else {
        toast.error('❌ Falha no reparo', {
          description: result.error || 'Erro desconhecido',
          duration: 6000,
        });
      }
    } catch (error: any) {
      console.error('Erro ao reparar listas:', error);
      toast.error('❌ Erro ao reparar', { description: error.message });
    } finally {
      setReparando(false);
    }
  }, [userId, toast]);

  // 🔁 Tentar novamente operações com falha
  const handleRetryFailedOps = useCallback(async () => {
    if (!userId) { toast.error('Usuário não autenticado'); return; }

    try {
      toast.info('🔁 Tentando novamente operações com falha...', { duration: 5000 });
      const reativadas = await retryFailedOperations();

      if (reativadas > 0) {
        toast.success(`✅ ${reativadas} operação(ões) reativada(s)`, {
          description: 'A sincronização tentará enviá-las novamente.',
          duration: 5000,
        });
        // Forçar processamento da fila
        import('@/services/queueService').then(({ processPendingOperations }) => {
          processPendingOperations().catch(console.error);
        });
      } else {
        toast.info('ℹ️ Nenhuma operação com falha para reativar', { duration: 4000 });
      }

      // Atualizar contagem
      const count = await countFailedOperations();
      setFailedOpsCount(count);
    } catch (error: any) {
      console.error('Erro ao reativar operações:', error);
      toast.error('❌ Erro ao reativar', { description: error.message });
    }
  }, [userId, toast]);

  // 🔍 Verificar integridade manual
  const handleVerificarIntegridade = useCallback(async () => {
    if (!userId) { toast.error('Usuário não autenticado'); return; }
    if (verificandoIntegridade) return;

    setVerificandoIntegridade(true);
    try {
      toast.info('🔍 Verificando integridade...', { duration: 4000 });
      const result = await verificarIntegridadeListas(userId);

      if (result.success && result.detalhes) {
        const d = result.detalhes;
        setUltimaVerificacao(new Date().toLocaleTimeString('pt-BR'));
        if (d.alerta) {
          toast.warning('⚠️ Dessincronização detectada', {
            description: d.mensagem,
            duration: 8000,
          });
        } else {
          toast.success('✅ Tudo sincronizado', {
            description: `${d.listas} listas, ${d.vinculosLocal} vínculos, ${d.questoesLocal} questões.`,
            duration: 5000,
          });
        }
      } else {
        toast.error('❌ Falha na verificação', { description: result.error });
      }
    } catch (error: any) {
      console.error('Erro ao verificar integridade:', error);
      toast.error('❌ Erro na verificação', { description: error.message });
    } finally {
      setVerificandoIntegridade(false);
    }
  }, [userId, toast]);

  const arrayToString = (arr: number[]) => arr.join(', ');
  const stringToArray = (str: string): number[] => str.split(',').map(s => parseInt(s.trim())).filter(n => !isNaN(n));

  return (
    <AppShell breadcrumb="Configurações" title="Configurações">
      {mensagem && (
        <div className={`mb-5 p-3 rounded-xl text-sm border ${
          mensagemTipo === 'success' ? 'bg-success/20 text-success border-success/20' : 
          mensagemTipo === 'error' ? 'bg-destructive/20 text-destructive border-destructive/20' : 
          mensagemTipo === 'warning' ? 'bg-warning/20 text-warning border-warning/20' : 
          'bg-primary/20 text-primary border-primary/20'
        }`}>
          {mensagem}
        </div>
      )}

      <div className="mx-auto max-w-3xl space-y-5">

        <Section id="perfil" title="Perfil" color={getCardColor(0)}>
          <div className="flex items-center gap-4 mb-5">
            <div className="relative">
              <UserAvatar 
                fotoUrl={avatarUrl} 
                avatarTipo={avatarTipo} 
                avatarId={avatarId} 
                nome={userName}
                className="h-16 w-16 border border-border"
              />
              
              <label
                htmlFor="avatar-upload"
                className="absolute bottom-0 right-0 grid h-6 w-6 place-items-center rounded-full bg-primary text-primary-foreground cursor-pointer hover:opacity-80 transition-opacity"
              >
                <Camera className="h-3 w-3" />
                <input id="avatar-upload" type="file" accept="image/*" onChange={handleUploadAvatar} className="hidden" disabled={uploading} />
              </label>
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-sm font-bold">{userName || "Usuário"}</div>
              <div className="text-xs text-foreground/45 truncate">{userEmail || "carregando..."}</div>
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-foreground/70">Nome</label>
              <input
                type="text"
                value={nomeTemp}
                onChange={(e) => setNomeTemp(e.target.value)}
                className="w-full rounded-xl border border-border bg-background px-4 py-3 text-sm text-foreground outline-none focus:border-primary placeholder:text-foreground/40"
              />
            </div>
            <div className="flex justify-end">
              <button
                onClick={handleSalvarNome}
                disabled={nomeTemp.trim() === userName || !nomeTemp.trim()}
                className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2 text-sm font-bold text-primary-foreground hover:opacity-90 disabled:opacity-40 transition-opacity"
              >
                <Save className="h-4 w-4" /> Salvar
              </button>
            </div>
          </div>

          {userId && (
            <div className="mt-6 pt-6 border-t border-border/40">
              <h3 className="text-xs font-bold uppercase tracking-widest text-foreground/45 mb-4">
                Identidade Visual
              </h3>
              <SeletorAvatar
                userId={userId}
                fotoUrl={avatarUrl}
                onAtualizar={(tipo, id) => {
                  setAvatarTipo(tipo);
                  setAvatarId(id);
                }}
              />
            </div>
          )}
        </Section>

        <Section id="aparencia" title="Aparência" color={getCardColor(1)}>
          <ConfigRow label="Tema" hint="Escolha entre escuro e claro">
            <div className="flex gap-1.5">
              {([
                ["escuro", "Escuro", <Moon key="m" className="h-3.5 w-3.5" />],
                ["claro", "Claro", <Sun key="s" className="h-3.5 w-3.5" />],
              ] as const).map(([k, l, i]) => (
                <button
                  key={k as string}
                  onClick={() => handleTemaChange(k as 'escuro' | 'claro')}
                  className={[
                    "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                    tema === k
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-surface text-foreground/70 hover:bg-surface-2",
                  ].join(" ")}
                >
                  {i} {l}
                </button>
              ))}
            </div>
          </ConfigRow>

          <ConfigRow label="Início do dia" hint="Hora em que o dia começa (ex: 4 = 4h da manhã)">
            <input
              type="number"
              min="0"
              max="23"
              value={flashcardSettings.day_start}
              onChange={(e) => setFlashcardSettings(prev => ({ ...prev, day_start: Number(e.target.value) }))}
              className="w-20 rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-primary text-center tabular-nums"
            />
          </ConfigRow>
        </Section>

        <Section id="estudo" title="Plano de estudos" color={getCardColor(2)}>
          {/* 🔥 ETIQUETA ADICIONADA AQUI: aj-prova */}
          <div className="space-y-3" data-tour="aj-prova">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-foreground/70">Prova-alvo *</label>
              <input
                type="text"
                value={provaNome}
                onChange={(e) => setProvaNome(e.target.value)}
                placeholder="Ex: Sua prova 2026"
                className="w-full rounded-xl border border-border bg-background px-4 py-3 text-sm text-foreground outline-none focus:border-primary placeholder:text-foreground/40"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-foreground/70">Data da prova *</label>
              <input
                type="date"
                value={provaData}
                onChange={(e) => setProvaData(e.target.value)}
                className="w-full rounded-xl border border-border bg-background px-4 py-3 text-sm text-foreground outline-none focus:border-primary"
              />
            </div>
            <div className="flex justify-end">
              <button
                onClick={handleSaveProva}
                disabled={salvandoProva}
                className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2 text-sm font-bold text-primary-foreground hover:opacity-90 disabled:opacity-50 transition-opacity"
              >
                {salvandoProva ? (<><Loader2 className="h-4 w-4 animate-spin" /> Salvando...</>) : (<><Save className="h-4 w-4" /> Salvar plano</>)}
              </button>
            </div>
          </div>
        </Section>

        <Section id="flashcards" title="Configurações de Flashcards" color={getCardColor(3)}>
          <ConfigRow label="Novos cards por dia" hint="Quantidade máxima de cards novos apresentados por dia">
            <input
              type="number"
              min="0"
              max="999"
              value={flashcardSettings.new_cards_per_day}
              onChange={(e) => setFlashcardSettings(prev => ({ ...prev, new_cards_per_day: Number(e.target.value) }))}
              className="w-20 rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-primary text-center tabular-nums"
            />
          </ConfigRow>

          <ConfigRow label="Mostrar tempo de resposta" hint="Exibe o tempo da próxima revisão durante o estudo">
            <Toggle
              checked={flashcardSettings.show_next_review_time}
              onChange={(v) => setFlashcardSettings(prev => ({ ...prev, show_next_review_time: v }))}
            />
          </ConfigRow>

          <ConfigRow label="Embaralhar cards" hint="Mostra os novos cards antes das revisões">
            <Toggle
              checked={flashcardSettings.show_new_first}
              onChange={(v) => setFlashcardSettings(prev => ({ ...prev, show_new_first: v }))}
            />
          </ConfigRow>

          {/* 🔥 ETIQUETA ADICIONADA AQUI: aj-limites */}
          <div className="mt-5 pt-5 border-t border-border/40" data-tour="aj-limites">
            <h3 className="text-xs font-bold uppercase tracking-widest text-foreground/45 mb-3">Limites diários</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-foreground/70">Limite total de cards por dia</label>
                <input
                  type="number" min="1" max="999"
                  value={flashcardSettings.daily_limit}
                  onChange={(e) => setFlashcardSettings(prev => ({ ...prev, daily_limit: Number(e.target.value) }))}
                  className="w-full rounded-xl border border-border bg-background px-4 py-2.5 text-sm text-foreground outline-none focus:border-primary tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-foreground/70">Máximo de revisões por dia</label>
                <input
                  type="number" min="0" max="999"
                  value={flashcardSettings.max_reviews_per_day}
                  onChange={(e) => setFlashcardSettings(prev => ({ ...prev, max_reviews_per_day: Number(e.target.value) }))}
                  className="w-full rounded-xl border border-border bg-background px-4 py-2.5 text-sm text-foreground outline-none focus:border-primary tabular-nums"
                />
              </div>
            </div>
          </div>

          <div className="mt-5 pt-5 border-t border-border/40">
            <h3 className="text-xs font-bold uppercase tracking-widest text-foreground/45 mb-3">Priorização e sanguessugas</h3>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-foreground/70">Limiar de sanguessuga (erros)</label>
              <input
                type="number" min="1" max="20"
                value={flashcardSettings.leech_threshold}
                onChange={(e) => setFlashcardSettings(prev => ({ ...prev, leech_threshold: Number(e.target.value) }))}
                className="w-32 rounded-xl border border-border bg-background px-4 py-2.5 text-sm text-foreground outline-none focus:border-primary tabular-nums"
              />
              <p className="mt-1 text-[11px] text-foreground/40">Quando um card atinge esse número de erros, ele é priorizado automaticamente.</p>
            </div>
          </div>

          <div className="mt-5 pt-5 border-t border-border/40">
            <h3 className="text-xs font-bold uppercase tracking-widest text-foreground/45 mb-3">Passos de aprendizado</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-foreground/70">Passos de aprendizado (min)</label>
                <input
                  type="text"
                  value={arrayToString(flashcardSettings.learning_steps)}
                  onChange={(e) => setFlashcardSettings(prev => ({ ...prev, learning_steps: stringToArray(e.target.value) }))}
                  placeholder="Ex: 1, 10"
                  className="w-full rounded-xl border border-border bg-background px-4 py-2.5 text-sm text-foreground outline-none focus:border-primary"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-foreground/70">Passos de reaprendizado (min)</label>
                <input
                  type="text"
                  value={arrayToString(flashcardSettings.relearning_steps)}
                  onChange={(e) => setFlashcardSettings(prev => ({ ...prev, relearning_steps: stringToArray(e.target.value) }))}
                  placeholder="Ex: 10"
                  className="w-full rounded-xl border border-border bg-background px-4 py-2.5 text-sm text-foreground outline-none focus:border-primary"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-foreground/70">Intervalo de graduação (dias)</label>
                <input
                  type="number" min="1" max="30"
                  value={flashcardSettings.graduating_interval}
                  onChange={(e) => setFlashcardSettings(prev => ({ ...prev, graduating_interval: Number(e.target.value) }))}
                  className="w-full rounded-xl border border-border bg-background px-4 py-2.5 text-sm text-foreground outline-none focus:border-primary tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-foreground/70">Intervalo fácil (dias)</label>
                <input
                  type="number" min="1" max="30"
                  value={flashcardSettings.easy_interval}
                  onChange={(e) => setFlashcardSettings(prev => ({ ...prev, easy_interval: Number(e.target.value) }))}
                  className="w-full rounded-xl border border-border bg-background px-4 py-2.5 text-sm text-foreground outline-none focus:border-primary tabular-nums"
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end mt-6">
            <button
              onClick={handleSaveFlashcardSettings}
              disabled={salvandoFlashcards}
              className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2 text-sm font-bold text-primary-foreground hover:opacity-90 disabled:opacity-50 transition-opacity"
            >
              {salvandoFlashcards ? (<><Loader2 className="h-4 w-4 animate-spin" /> Salvando...</>) : (<><Save className="h-4 w-4" /> Salvar configurações</>)}
            </button>
          </div>
        </Section>

        <Section id="dados" title="Dados e sincronização" color={getCardColor(4)}>
          {/* 🔥 ETIQUETA ADICIONADA AQUI: aj-anki */}
          <div className="mb-5" data-tour="aj-anki">
            <h3 className="text-xs font-bold uppercase tracking-widest text-foreground/45 mb-3">Importar flashcards do Anki</h3>
            <p className="text-xs text-foreground/45 mb-3">Formatos: .txt, .csv, .apkg (tab separado: pergunta → resposta)</p>

            <label className={`block w-full border-2 border-dashed ${
              importando ? 'border-primary/30 bg-primary/10' : 'border-border hover:border-primary/40'
            } py-4 text-center rounded-xl cursor-pointer transition-colors`}>
              <input ref={fileInputRef} type="file" accept=".txt,.apkg,.csv" onChange={importarAnki} className="hidden" disabled={importando} />
              <div className="flex flex-col items-center gap-2">
                <Upload className={`w-6 h-6 ${importando ? 'text-primary animate-pulse' : 'text-foreground/45'}`} />
                <span className="text-sm text-foreground/65">{importando ? '⏳ Importando...' : 'Clique para selecionar arquivo'}</span>
                <span className="text-xs text-foreground/35">.txt, .csv ou .apkg</span>
              </div>
            </label>

            {showPreview && importPreview.length > 0 && (
              <div className="mt-3">
                <button onClick={() => setShowPreview(!showPreview)} className="flex items-center gap-1 text-xs text-primary hover:text-primary/80 transition-colors">
                  {showPreview ? '▼' : '▶'} Preview dos primeiros cards
                </button>
                {showPreview && (
                  <div className="mt-2 space-y-1 max-h-48 overflow-y-auto">
                    {importPreview.map((card, index) => (
                      <div key={index} className="bg-white/5 rounded-lg p-2 text-xs">
                        <span className="text-primary">Pergunta:</span> {card.front}<br />
                        <span className="text-accent">Resposta:</span> {card.back}
                      </div>
                    ))}
                    {importStats.total > 10 && (<p className="text-xs text-foreground/35 text-center">+ {importStats.total - 10} cards</p>)}
                  </div>
                )}
              </div>
            )}

            {importStats.total > 0 && (
              <div className="mt-3 grid grid-cols-4 gap-2 text-center">
                <div className="bg-white/5 rounded-lg p-2">
                  <p className="text-lg font-bold">{importStats.total}</p>
                  <p className="text-[10px] text-foreground/45">Total</p>
                </div>
                <div className="bg-success/10 rounded-lg p-2">
                  <p className="text-lg font-bold text-success">{importStats.importados}</p>
                  <p className="text-[10px] text-foreground/45">Importados</p>
                </div>
                <div className="bg-warning/10 rounded-lg p-2">
                  <p className="text-lg font-bold text-warning">{importStats.ignorados}</p>
                  <p className="text-[10px] text-foreground/45">Ignorados</p>
                </div>
                <div className="bg-destructive/10 rounded-lg p-2">
                  <p className="text-lg font-bold text-destructive">{importStats.erros}</p>
                  <p className="text-[10px] text-foreground/45">Erros</p>
                </div>
              </div>
            )}
          </div>

          {/* 🔥 ETIQUETA ADICIONADA AQUI: aj-backup */}
          <div className="pt-5 border-t border-border/40" data-tour="aj-backup">
            <h3 className="text-xs font-bold uppercase tracking-widest text-foreground/45 mb-3">Backup dos dados</h3>

            {backupMensagem && (
              <div className={`mb-3 p-2 rounded-lg text-sm ${
                backupMensagemTipo === 'success' ? 'bg-success/20 text-success' : 
                backupMensagemTipo === 'error' ? 'bg-destructive/20 text-destructive' : 
                'bg-warning/20 text-warning'
              }`}>
                {backupMensagem}
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                onClick={exportarBackup}
                className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-4 py-2 text-xs font-medium text-foreground/70 hover:bg-surface-2 transition-colors"
              >
                <Download className="h-3.5 w-3.5" /> Exportar dados
              </button>
              <label className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-4 py-2 text-xs font-medium text-foreground/70 hover:bg-surface-2 transition-colors cursor-pointer">
                <Upload className="h-3.5 w-3.5" /> Importar
                <input ref={backupFileInputRef} type="file" accept=".json" onChange={importarBackup} className="hidden" />
              </label>
            </div>
            <p className="mt-3 text-[11px] text-foreground/40">Exporta todos os seus dados (disciplinas, flashcards, erros, revisões, estudos)</p>
          </div>

          {/* 🔧 Sincronização e Reparo de Listas */}
          <div className="pt-5 border-t border-border/40">
            <h3 className="text-xs font-bold uppercase tracking-widest text-foreground/45 mb-3">Sincronização e Reparo de Listas</h3>

            {/* Badge de operações com falha */}
            {failedOpsCount > 0 && (
              <div className="mb-4 p-3 rounded-xl bg-destructive/10 border border-destructive/20">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="h-5 w-5 text-destructive" />
                    <div>
                      <p className="text-sm font-medium text-destructive">
                        {failedOpsCount} operação(ões) com falha na fila
                      </p>
                      <p className="text-xs text-foreground/50">
                        Dados não sincronizados. Clique em "Tentar novamente" para reenviar.
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={handleRetryFailedOps}
                    className="inline-flex items-center gap-1.5 rounded-full border border-destructive/40 bg-destructive/10 px-3 py-1.5 text-xs font-medium text-destructive hover:bg-destructive/20 transition-colors"
                  >
                    <RefreshCw className="h-3.5 w-3.5" /> Tentar novamente
                  </button>
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                onClick={handleRepararListas}
                disabled={reparando}
                className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-4 py-2 text-xs font-medium text-foreground/70 hover:bg-surface-2 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Wrench className="h-3.5 w-3.5" />
                {reparando ? '⏳ Reparando...' : 'Reparar listas'}
              </button>
              <button
                onClick={handleVerificarIntegridade}
                disabled={verificandoIntegridade}
                className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-4 py-2 text-xs font-medium text-foreground/70 hover:bg-surface-2 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                {verificandoIntegridade ? '⏳ Verificando...' : 'Verificar integridade'}
              </button>
            </div>

            {ultimaVerificacao && (
              <p className="mt-2 text-[11px] text-foreground/40">
                Última verificação: {ultimaVerificacao}
              </p>
            )}

            <p className="mt-3 text-[11px] text-foreground/40">
              Reenvia todas as questões e vínculos locais ao servidor (upsert). Útil se listas abrirem vazias
              após migração de banco ou problemas de sync.
            </p>
          </div>
        </Section>

        {desktop && user?.id && (
          <Section id="ia-notas" title="IA nas anotações" color={getCardColor(1)}>
            <ConsentimentoIa userId={user.id} comApagar />
            <ConsentimentoCards userId={user.id} />
            <ChaveEstendido userId={user.id} />
          </Section>
        )}

        <Section id="ia-admin" title="Administração de IA" color={getCardColor(6)}>
          <Dialog>
            <DialogTrigger asChild>
              <button className="inline-flex items-center gap-2 rounded-full border border-primary/40 bg-primary/10 px-4 py-2 text-sm font-medium text-primary hover:bg-primary/15 transition-colors">
                <ShieldAlert className="h-4 w-4" /> Abrir Painel IA
              </button>
            </DialogTrigger>
            <DialogContent className="max-w-4xl max-h-[80vh] overflow-y-auto">
              <PainelProvedoresIa />
            </DialogContent>
          </Dialog>
        </Section>
        <Section id="conta" title="Conta" color={getCardColor(5)}>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={handleLogout}
              className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-4 py-2 text-sm font-medium text-foreground/70 hover:bg-surface-2 transition-colors"
            >
              <LogOut className="h-4 w-4" /> Sair
            </button>
            <button
              onClick={reabrirTour}
              className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-4 py-2 text-sm font-medium text-foreground/70 hover:bg-surface-2 transition-colors"
            >
              <HelpCircle className="h-4 w-4" /> Reabrir tour
            </button>
            <button
              onClick={handleDeleteAccount}
              disabled={deletandoConta}
              className="inline-flex items-center gap-2 rounded-full border border-destructive/40 bg-destructive/10 px-4 py-2 text-sm font-medium text-destructive hover:bg-destructive/15 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {deletandoConta ? (<><Loader2 className="h-4 w-4 animate-spin" /> Excluindo...</>) : (<><Trash2 className="h-4 w-4" /> Excluir conta</>)}
            </button>
          </div>
        </Section>
      </div>
      {dialogoSaida}
    </AppShell>
  );
}

function Section({ id, title, color, children }: {
  id: string;
  title: string;
  color: string;
  children: React.ReactNode;
}) {
  return (
    <section
      id={id}
      className="card-lip p-6 scroll-mt-20"
      style={{ '--lip': color } as React.CSSProperties}
    >
      <h2 className="font-display text-lg font-bold tracking-tight mb-4">{title}</h2>
      <div>{children}</div>
    </section>
  );
}

function ConfigRow({ label, hint, children }: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-3 border-b border-border/40 last:border-0">
      <div className="min-w-0 flex-1">
        <div className="text-sm font-medium">{label}</div>
        {hint && <div className="text-[11px] text-foreground/45 mt-0.5">{hint}</div>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

function Toggle({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={[
        "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors",
        checked ? "bg-primary" : "bg-white/10",
      ].join(" ")}
    >
      <span
        className={[
          "inline-block h-4 w-4 transform rounded-full bg-white transition-transform",
          checked ? "translate-x-6" : "translate-x-1",
        ].join(" ")}
      />
    </button>
  );
}