import React, { useState, useEffect } from 'react';
import { 
  Cpu, 
  Terminal, 
  Settings, 
  AlertTriangle, 
  CheckCircle, 
  XOctagon, 
  Code, 
  Copy, 
  Check, 
  Trash2, 
  Clock, 
  BookOpen, 
  FileText, 
  ChevronDown, 
  RefreshCw,
  Sliders,
  Sparkles,
  Info
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { subscribeToLogs, clearLogs, LLMLog, llmLogs } from '../lib/llm';
import { Session, Rubric } from '../types';

interface ExpertDashboardProps {
  currentSession: Session;
  isPremiumDiffingEnabled: boolean;
  isHighlightExtractionEnabled: boolean;
  aiProvider: string;
  aiModel: string;
  correctionMode?: "standard" | "review";
  reviewProvider?: string;
  reviewModel?: string;
}

export function ExpertDashboard({
  currentSession,
  isPremiumDiffingEnabled,
  isHighlightExtractionEnabled,
  aiProvider,
  aiModel,
  correctionMode = "standard",
  reviewProvider = "auto",
  reviewModel = "auto",
}: ExpertDashboardProps) {
  const [logs, setLogs] = useState<LLMLog[]>(() => [...llmLogs]);
  const [selectedPromptTab, setSelectedPromptTab] = useState<'grade' | 'create_rubric' | 'refine_rubric' | 'global_insights'>('grade');
  const [expandedLogId, setExpandedLogId] = useState<string | null>(null);
  const [copiedText, setCopiedText] = useState<string | null>(null);
  const [showConfirmClear, setShowConfirmClear] = useState(false);

  // Auto-reset clear confirmation
  useEffect(() => {
    if (showConfirmClear) {
      const timer = setTimeout(() => setShowConfirmClear(false), 4000);
      return () => clearTimeout(timer);
    }
  }, [showConfirmClear]);

  // Subscribe to real-time logs
  useEffect(() => {
    return subscribeToLogs(() => {
      setLogs([...llmLogs]);
    });
  }, []);

  const handleCopy = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    setCopiedText(label);
    setTimeout(() => setCopiedText(null), 2000);
  };

  const rubric = currentSession.rubric;
  const assignmentsCount = currentSession.assignments?.length || 0;

  const isReviewActive = correctionMode === 'review';
  const baseProf = rubric?.classLevel 
    ? `Tu es un professeur de niveau ${rubric.classLevel} extrêmement expérimenté, rigoureux, attentif au moindre détail et doué d'une patience pédagogique exemplaire.`
    : `Tu es un professeur collégial extrêmement expérimenté, rigoureux, attentif au moindre détail et doué d'une patience pédagogique exemplaire.`;
  
  const standardSysInstruction = baseProf +
    ` Évalue de façon incroyablement précise cette copie d'élève en utilisant le barème fourni, sans commettre d'erreur logique ou de jugement hâtif. ` +
    `En tant qu'expert pédagogique, tu maîtrises parfaitement la correction des exercices de type "textes à trous" (complétions de phrases), "QCM", "formules" ou "calculs". ` +
    `Tu analyses intelligemment les réponses d'élèves en te basant sur le SENS PHYSIQUE et SCIENTIFIQUE ou la cohérence logique globale plutôt que sur des expressions littérales figées. ` +
    `Tu es très indulgent avec les petits écarts d'OCR ou de transcription (ex: apostrophe d' manquante ou inversée, minuscules/majuscules, virgules superflues, ou variations de ponctuation) si la notion sous-jacente est manifestement comprise d'après le contexte.`;

  const reviewSysInstruction = (rubric?.classLevel
    ? `Tu es un inspecteur d'académie de niveau ${rubric.classLevel} extrêmement rigoureux, juste, doué d'une haute autorité d'impartialité et d'une bienveillance exemplaire.`
    : `Tu es un inspecteur d'académie extrêmement rigoureux, juste, doué d'une haute autorité d'impartialité et d'une bienveillance exemplaire.`) +
    ` Ta mission est de réaliser une correction d'élite de haute précision doublée d'un ARBITRAGE DE RELECTURE CRITIQUE ET APPROFONDI. ` +
    `Tu maîtrises parfaitement la correction de devoir et l'analyse de copies (même avec transcription OCR de scans/photos). ` +
    `Tu analyses le fond avec minutie : fonde ton évaluation sur la cohérence logique globale, le SENS PHYSIQUE ou SCIENTIFIQUE plutôt que sur une expression textuelle rigide ou figée de l'énoncé d'origine.` +
    ` Tu traques de manière obsessionnelle toute omission d'OCR ou de saut de ligne : s'il s'avère qu'une réponse valide est présente sous une autre forme, est décalée ou contient des variations de ponctuation, tu l'identifies et réajustes la note. ` +
    `Pour chaque critère, effectue une critique de relecture pas-à-pas approfondie sous le champ 'analyticalVerification' avant d'attribuer les points d'évaluation finaux.`;

  // Live Prompt Construction Definitions
  const livePrompts = {
    grade: {
      title: isReviewActive ? "Double-Passe Révisée : Arbitrage Inspecteur (gradeAssignment)" : "Correction de copie standard (gradeAssignment)",
      description: isReviewActive 
        ? "Prompt déclenché en mode Double-Passe pour analyser la copie, repérer les oublis d'OCR, critiquer la rigueur et réévaluer équitablement."
        : "Prompt standard pour analyser la copie brute en une passe avec une correction fluide et bienveillante.",
      systemInstruction: isReviewActive ? reviewSysInstruction : standardSysInstruction,
      userPrompt: `BARÈME:
${JSON.stringify({ 
  title: rubric?.title || "Titre du devoir", 
  classLevel: rubric?.classLevel || "Non spécifié", 
  totalPoints: rubric?.totalPoints || 20, 
  criteria: rubric?.criteria?.map(c => ({ id: c.id, name: c.name, description: c.description, maxPoints: c.maxPoints })) || [] 
}, null, 2)}

${rubric?.teacherInstructions ? `INSTRUCTIONS DE CORRECTION SPÉCIFIQUES DU PROFESSEUR :\n${rubric.teacherInstructions}\n⚠️ Tu DOIS impérativement appliquer et respecter ces consignes spécifiques lors de ta correction.\n` : ""}
NOM DE FICHIER D'ORIGINE : [Nom de la copie ou du fichier de l'élève]
⚠️ NOTE IMPORTANTE SUR LE NOM DE FICHIER : [...]

${isPremiumDiffingEnabled && currentSession.rubricFile ? `📌 MODE COMPARATIF PREMIUM ACTIVÉ (DOUBLE-COPIE) :
Tu pas reçu deux documents pour cette requête :
1. LE SUJET VIERGE / ÉNONCÉ D'ORIGINE : Nommé "${currentSession.rubricFile.name}"
2. LA COPIE DE L'ÉLÈVE REMPLIE...` : "DONNÉES DU DEVOIR ET DE LA COPIE :\n[Texte extrait ou rattaché de la copie de l'élève]"}

Instructions de correction :
1. Analyse la copie [...]
2. Calcule la note totale [...]
${isHighlightExtractionEnabled 
  ? "6. Donne un score et remplit 'associatedQuotes' avec les extraits exacts déduits...\n8. Remplis le tableau 'detectedStudentAnswers' avec les phrases exactes en français saisies par l'élève..." 
  : "6. Donne un score et justifie mais laisse les tableaux d'extraits 'associatedQuotes' et 'detectedStudentAnswers' vides."}`
    },
    create_rubric: {
      title: "Génération automatique de barème (generateRubricFromSubject)",
      description: "Prompt déclenché pour élaborer un éventail de critères de notation à partir du sujet saisi par le prof.",
      systemInstruction: rubric?.classLevel 
        ? `Tu es un expert pédagogique. Tu devez créer un barème adapté au niveau : ${rubric.classLevel}.` 
        : `Tu es un expert pédagogique.`,
      userPrompt: `Voici l'énoncé vierge, le sujet ou la description d'un devoir : 
"[Sujet, objectifs ou énoncé de votre devoir]" 

Analyse ce document... Crée un barème de notation équilibré adapté au programme...
COHÉRENCE DU NOMMAGE : L'interface affiche le nom des critères...`
    },
    refine_rubric: {
      title: "Ajustement & Conseils (refineRubric)",
      description: "Prompt utilisé pour modifier de façon ciblée ou dialoguer avec l'IA au sujet du barème configuré.",
      systemInstruction: "Tu es un expert pédagogique. Un professeur te demande de modifier un barème existant ou te demande conseil. Exprime-toi dans un français irréprochable et naturel.",
      userPrompt: `BARÈME ACTUEL:
${JSON.stringify(rubric || { title: "Devoir exemple", totalPoints: 20, criteria: [] }, null, 2)}

INSTRUCTIONS OU QUESTION DU PROFESSEUR:
"[Instructions textuelles saisies par le professeur, ex: 'Baisse la part d'orthographe à 2 pts']"`
    },
    global_insights: {
      title: "Bilan global de classe (generateGlobalInsights)",
      description: "Prompt utilisé pour consolider les notes de toutes les copies corrigées et en extraire des graphiques et explications.",
      systemInstruction: "Tu es un conseiller pédagogique expert. Ta mission est d'analyser les résultats d'une évaluation pour en tirer une critique constructive de l'épreuve et du barème.",
      userPrompt: `SUJET ORIGINAL:
[Description du sujet du devoir...]

BARÈME UTILISÉ:
${JSON.stringify({ title: rubric?.title || "Titre", totalPoints: rubric?.totalPoints || 20 }, null, 2)}

RÉSULTATS DES ÉLÈVES (Résumé, max 50 premiers) :
[Liste condensée des notes et critères validés par chaque élève corrigé...]`
    }
  };

  const activePrompt = livePrompts[selectedPromptTab];

  return (
    <div className="space-y-8 max-w-7xl mx-auto py-2 px-1 text-stone-900 animate-in fade-in duration-300">
      {/* Title & Introduction Block */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-stone-200 pb-5">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-stone-900 text-white rounded-xl shadow-xs">
              <Cpu size={20} className="stroke-[2.5]" />
            </div>
            <h1 className="text-xl font-bold tracking-tight text-stone-950 font-sans">
              Console Expert & Télémétrie
            </h1>
          </div>
          <p className="text-xs text-stone-500 max-w-2xl font-normal leading-relaxed">
            Espace d'audit technique pour contrôler la structure des invites (System Prompts) envoyées aux modèles d'IA, diagnostiquer les flux de données et superviser les logs d'accès réseau en direct.
          </p>
        </div>

        {/* Quick Toggles Summary */}
        <div className="flex flex-wrap items-center gap-1.5 p-1 bg-stone-50 rounded-[16px] border border-stone-200 self-start md:self-center">
          <div className="flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-bold text-stone-600 bg-white shadow-xs rounded-xl border border-stone-200">
            <Sliders size={12} className="text-stone-400" />
            <span>Régime actif :</span>
          </div>
          <span className={`px-2 py-0.5 text-[10px] font-bold rounded-lg border ${correctionMode === 'review' ? 'bg-[#FAF5FF] text-[#6B21A8] border-[#E9D5FF]' : 'bg-emerald-50 text-emerald-700 border-emerald-200/60'}`}>
            Mode : {correctionMode === 'review' ? '🕵️‍♂️ Double-Passe' : '⭐ Standard'}
          </span>
          {correctionMode === 'review' && (
            <span className="px-2 py-0.5 text-[10px] font-bold rounded-lg bg-[#FAF5FF] text-[#6B21A8] border border-[#E9D5FF]">
              Inspecteur : {
                reviewModel === 'auto' ? 'Auto-pairing' :
                reviewModel === 'gemini-3.1-pro-preview' ? 'Gemini 3.1 Pro' :
                reviewModel === 'mistral-large-latest' ? 'Mistral Large' :
                reviewModel === 'anthropic/claude-3.5-sonnet' ? 'Claude 3.5 Sonnet' :
                reviewModel
              }
            </span>
          )}
          <span className={`px-2 py-0.5 text-[10px] font-bold rounded-lg ${isPremiumDiffingEnabled ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/60' : 'bg-stone-100 text-stone-400 border border-transparent'}`}>
            Double Copie : {isPremiumDiffingEnabled ? 'Actif' : 'Off'}
          </span>
          <span className={`px-2 py-0.5 text-[10px] font-bold rounded-lg ${isHighlightExtractionEnabled ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/60' : 'bg-stone-100 text-stone-400 border border-transparent'}`}>
            Surlignage : {isHighlightExtractionEnabled ? 'Actif' : 'Off'}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Live Prompt Configurator */}
        <div className="lg:col-span-12 space-y-6">
          <div className="bg-white rounded-[28px] shadow-xs overflow-hidden">
            <div className="px-6 py-5 border-b border-stone-100 bg-stone-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <Terminal size={18} className="text-stone-500" />
                <h2 className="text-[13px] font-extrabold uppercase tracking-wider text-stone-800">
                  Invites de commande en direct (System & User Prompts)
                </h2>
              </div>

              {/* Selector Tabs for API endpoints */}
              <div className="flex flex-wrap gap-1 p-0.5 bg-stone-100 rounded-xl border border-stone-200/50">
                {(Object.keys(livePrompts) as Array<keyof typeof livePrompts>).map((tab) => (
                  <button
                    key={tab}
                    onClick={() => setSelectedPromptTab(tab)}
                    className={`px-3 py-1 text-[10.5px] font-extrabold tracking-tight rounded-lg transition-all ${selectedPromptTab === tab ? 'bg-white text-stone-900 shadow-xs' : 'text-stone-500 hover:text-stone-900'}`}
                  >
                    {tab === 'grade' ? 'Correction' : tab === 'create_rubric' ? 'Nouveau Barème' : tab === 'refine_rubric' ? 'Ajustement' : 'Bilan Global'}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-6 space-y-5">
              <div className="space-y-1 bg-stone-50/80 border border-stone-100 rounded-2xl p-4">
                <div className="flex items-center gap-1.5 text-stone-800 font-bold text-xs">
                  <Sparkles size={14} className="text-amber-500" />
                  <h3>{activePrompt.title}</h3>
                </div>
                <p className="text-[11px] text-stone-500 pl-5">
                  {activePrompt.description}
                </p>
              </div>

              {/* Dynamic Variables Checker Column in layout */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-1">
                {/* System Instruction Panel */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-black uppercase tracking-widest text-stone-400">
                      Instructions Système (systemInstruction)
                    </span>
                    <button
                      onClick={() => handleCopy(activePrompt.systemInstruction, 'sys')}
                      className="text-stone-400 hover:text-stone-800 p-1 rounded hover:bg-stone-50 transition-all flex items-center gap-1 text-[10.5px] font-bold"
                    >
                      {copiedText === 'sys' ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} />}
                      {copiedText === 'sys' ? 'Copié' : 'Copier'}
                    </button>
                  </div>
                  <div className="bg-[#1C1C1E] text-stone-200 p-4 rounded-2xl font-mono text-[11.5px] leading-relaxed border border-[#2C2C2E] min-h-[100px] overflow-x-auto whitespace-pre-wrap selection:bg-stone-700/80">
                    {activePrompt.systemInstruction}
                  </div>
                </div>

                {/* User Prompt Panel */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-black uppercase tracking-widest text-stone-400">
                      Corps d'invites d'évaluation (userPrompt)
                    </span>
                    <button
                      onClick={() => handleCopy(activePrompt.userPrompt, 'user')}
                      className="text-stone-400 hover:text-stone-800 p-1 rounded hover:bg-stone-50 transition-all flex items-center gap-1 text-[10.5px] font-bold"
                    >
                      {copiedText === 'user' ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} />}
                      {copiedText === 'user' ? 'Copié' : 'Copier'}
                    </button>
                  </div>
                  <div className="bg-[#1C1C1E] text-[#E4E4E7] p-4 rounded-2xl font-mono text-[11.5px] leading-relaxed border border-[#2C2C2E] max-h-[300px] overflow-y-auto whitespace-pre-wrap scrollbar-thin scrollbar-thumb-stone-800 selection:bg-stone-700/80">
                    {activePrompt.userPrompt}
                  </div>
                </div>
              </div>

              {/* Footer Note */}
              <div className="flex items-center gap-2 text-[10.5px] text-stone-400 bg-stone-50/50 p-3 rounded-xl border border-stone-100">
                <Info size={13} className="shrink-0 text-stone-400" />
                <span>
                  Note : Les variables textuelles comme <code>[Transcription de la copie d'élève]</code> ou les fichiers binaires encodés en base64 s'injectent dynamiquement au moment de l'appel pour limiter de saturer l'espace de stockage de cache.
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Dynamic Logging System Panel */}
        <div className="lg:col-span-12 space-y-6">
          <div className="bg-white rounded-[28px] shadow-xs overflow-hidden">
            <div className="px-6 py-5 border-b border-stone-100 bg-stone-50/50 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Code size={18} className="text-stone-500" />
                <h2 className="text-[13px] font-extrabold uppercase tracking-wider text-stone-800">
                  Flux réseau & Logs d'appels API ({logs.length})
                </h2>
              </div>

              {logs.length > 0 && (
                <div className="relative flex items-center gap-1.5 min-h-[32px]">
                  <AnimatePresence mode="popLayout" initial={false}>
                    {!showConfirmClear ? (
                      <motion.button
                        key="clear-btn"
                        initial={{ opacity: 0, scale: 0.95, y: 2 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.95, y: -2 }}
                        transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
                        onClick={() => setShowConfirmClear(true)}
                        className="px-3 py-1.5 text-[10.5px] font-extrabold text-stone-500 hover:text-red-600 hover:bg-red-50/50 rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer border border-stone-200"
                        title="Effacer l'historique de télémétrie"
                      >
                        <Trash2 size={12} />
                        Effacer
                      </motion.button>
                    ) : (
                      <motion.div
                        key="confirm-group"
                        initial={{ opacity: 0, scale: 0.95, y: 2 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.95, y: -2 }}
                        transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
                        className="flex items-center gap-1 bg-red-50/60 p-1 rounded-xl border border-red-200/50"
                      >
                        <span className="text-[10px] font-bold text-red-700 px-2 pl-2 md:inline hidden select-none">
                          Confirmer la purge ?
                        </span>
                        <button
                          onClick={() => {
                            clearLogs();
                            setShowConfirmClear(false);
                          }}
                          className="px-2.5 py-1 text-[10px] font-extrabold bg-red-600 hover:bg-red-700 text-white rounded-lg transition-colors cursor-pointer shadow-xs"
                        >
                          Oui, effacer
                        </button>
                        <button
                          onClick={() => setShowConfirmClear(false)}
                          className="px-2.5 py-1 text-[10px] font-extrabold text-stone-600 hover:text-stone-800 hover:bg-stone-100 rounded-lg transition-colors cursor-pointer"
                        >
                          Annuler
                        </button>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              )}
            </div>

            <div className="p-6">
              {logs.length === 0 ? (
                <div className="flex flex-col items-center justify-center text-center py-10 px-4">
                  <div className="p-3 bg-stone-50 border border-stone-100 rounded-2xl text-stone-400 mb-3 hover:scale-105 duration-300">
                    <Terminal size={24} />
                  </div>
                  <span className="text-xs font-bold text-stone-600 mb-1">
                    Aucun appel enregistré
                  </span>
                  <p className="text-[11px] text-stone-400 max-w-sm">
                    Les appels réseau avec l'IA s'afficheront ici en temps réel au fur et à mesure que vous créerez des barèmes ou corrigerez des copies.
                  </p>
                </div>
              ) : (
                <div className="space-y-3.5 max-h-[500px] overflow-y-auto pr-1">
                  {logs.map((log) => {
                    const isExpanded = expandedLogId === log.id;
                    const date = new Date(log.timestamp).toLocaleTimeString();
                    
                    return (
                      <div 
                        key={log.id} 
                        className={`border rounded-2xl overflow-hidden transition-all duration-300 ${
                          isExpanded 
                            ? 'border-stone-300/80 shadow-sm bg-stone-50/30' 
                            : 'border-stone-200 bg-white hover:border-stone-300 hover:shadow-xs'
                        }`}
                      >
                        {/* Log Bar Header */}
                        <div 
                          onClick={() => setExpandedLogId(isExpanded ? null : log.id)}
                          className="px-4 py-3 sm:px-5 flex flex-wrap items-center justify-between gap-3 cursor-pointer select-none"
                        >
                          <div className="flex items-center gap-3">
                            {/* Icon status */}
                            {log.status === 'pending' ? (
                              <div className="w-5 h-5 rounded-md bg-stone-100 text-stone-500 flex items-center justify-center">
                                <RefreshCw size={12} className="animate-spin text-stone-500" />
                              </div>
                            ) : log.status === 'success' ? (
                              <div className="w-5 h-5 rounded-md bg-emerald-50 text-emerald-600 flex items-center justify-center border border-emerald-200/50">
                                <CheckCircle size={12} />
                              </div>
                            ) : (
                              <div className="w-5 h-5 rounded-md bg-red-50 text-red-600 flex items-center justify-center border border-red-200/50">
                                <XOctagon size={12} />
                              </div>
                            )}

                            {/* Label & model */}
                            <div className="space-y-0.5">
                              <div className="flex items-center gap-1.5">
                                <span className="text-xs font-bold text-stone-800">
                                  {log.systemInstruction.includes('Tu es un professeur de niveau') || log.systemInstruction.includes('Évalue rigoureusement')
                                    ? 'Évaluation copie' 
                                    : log.systemInstruction.includes('modifier un barème') 
                                      ? 'Ajustement barème' 
                                      : log.systemInstruction.includes('créer un barème')
                                        ? 'Génération barème'
                                        : 'Requête IA'}
                                </span>
                                <span className="text-[10px] font-semibold text-stone-400 bg-stone-50 px-1.5 py-0.5 rounded border border-stone-200/50">
                                  ID: {log.id}
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5 text-[10px] text-stone-400 font-mono">
                                <span>{log.provider.toUpperCase()}</span>
                                <span>•</span>
                                <span className="truncate max-w-[120px]">{log.model}</span>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-3">
                            {/* Duration badge */}
                            {log.duration && (
                              <div className="flex items-center gap-1 text-[10px] font-bold text-stone-500 bg-stone-50 px-2 py-0.5 border border-stone-200/60 rounded-xl">
                                <Clock size={10} className="text-stone-400" />
                                <span>{(log.duration / 1000).toFixed(2)}s</span>
                              </div>
                            )}

                            {/* Date */}
                            <span className="text-[10px] font-semibold text-stone-400">
                              {date}
                            </span>

                            <ChevronDown 
                              size={14} 
                              className={`text-stone-400 transition-transform duration-300 ${isExpanded ? 'rotate-180 text-stone-700' : ''}`} 
                            />
                          </div>
                        </div>

                        {/* Collapsible Content */}
                        <AnimatePresence initial={false}>
                          {isExpanded && (
                            <motion.div
                              initial={{ height: 0 }}
                              animate={{ height: "auto" }}
                              exit={{ height: 0 }}
                              className="overflow-hidden border-t border-stone-100 bg-[#161617]"
                            >
                              <div className="p-4 sm:p-5 space-y-4 font-mono text-[11px] text-stone-300">
                                {/* Details and variables */}
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 border-b border-[#2C2C2E] pb-3">
                                  <div className="space-y-1">
                                    <span className="text-[9px] font-black uppercase tracking-widest text-stone-500 block">
                                      Données d'appel & Pièces jointes
                                    </span>
                                    <div className="text-white">
                                      Nombre de fichiers : {log.filesCount} 
                                      {log.filesNames.length > 0 && ` (${log.filesNames.join(', ')})`}
                                    </div>
                                  </div>
                                  <div className="space-y-1">
                                    <span className="text-[9px] font-black uppercase tracking-widest text-stone-500 block">
                                      Options de configuration
                                    </span>
                                    <div className="flex gap-2.5">
                                      <span className={log.options.premiumDiffing ? 'text-emerald-400 font-bold' : 'text-stone-500'}>
                                        Premium Diffing: {log.options.premiumDiffing ? 'OUI' : 'NON'}
                                      </span>
                                      <span className={log.options.extractHighlights ? 'text-emerald-400 font-bold' : 'text-stone-500'}>
                                        Surlignage: {log.options.extractHighlights ? 'OUI' : 'NON'}
                                      </span>
                                    </div>
                                  </div>
                                </div>

                                {/* Inputs */}
                                <div className="space-y-2">
                                  <div className="flex items-center justify-between">
                                    <span className="text-[9px] font-black uppercase tracking-widest text-stone-500">
                                      System Instruction & Prompt envoyés
                                    </span>
                                    <button
                                      onClick={() => handleCopy(`${log.systemInstruction}\n\n${log.userPrompt}`, log.id + '_payload')}
                                      className="text-stone-400 hover:text-white flex items-center gap-1 border border-[#2C2C2E] px-2 py-0.5 rounded-md hover:bg-[#2C2C2E] transition-all text-[9.5px]"
                                    >
                                      {copiedText === log.id + '_payload' ? <Check size={11} className="text-emerald-400" /> : <Copy size={11} />}
                                      Copier l'invite
                                    </button>
                                  </div>
                                  <div className="bg-[#1C1C1E] p-3 rounded-xl border border-[#2C2C2E] max-h-40 overflow-y-auto whitespace-pre-wrap select-text text-stone-300">
                                    <div className="text-stone-500 font-bold text-[10px] uppercase tracking-wider mb-1">
                                      [System Instruction]
                                    </div>
                                    <div className="mb-3 text-[#A1A1AA]">{log.systemInstruction}</div>
                                    <div className="text-stone-500 font-bold text-[10px] uppercase tracking-wider mb-1">
                                      [User Prompt]
                                    </div>
                                    <div className="text-white">{log.userPrompt}</div>
                                  </div>
                                </div>

                                {/* Outputs (JSON or Error text) */}
                                <div className="space-y-2">
                                  <div className="flex items-center justify-between">
                                    <span className="text-[9px] font-black uppercase tracking-widest text-stone-500">
                                      Réponse ou Trace d'erreur reçue
                                    </span>
                                    {log.status === 'success' && (
                                      <button
                                        onClick={() => handleCopy(JSON.stringify(log.response, null, 2), log.id + '_res')}
                                        className="text-stone-400 hover:text-white flex items-center gap-1 border border-[#2C2C2E] px-2 py-0.5 rounded-md hover:bg-[#2C2C2E] transition-all text-[9.5px]"
                                      >
                                        {copiedText === log.id + '_res' ? <Check size={11} className="text-emerald-400" /> : <Copy size={11} />}
                                        Copier le JSON reçu
                                      </button>
                                    )}
                                  </div>
                                  {log.status === 'success' ? (
                                    <div className="bg-[#1C1C1E] p-3 rounded-xl border border-[#2C2C2E] max-h-60 overflow-y-auto text-[#34D399] selection:bg-stone-700/80">
                                      <pre className="whitespace-pre-wrap select-text">{JSON.stringify(log.response, null, 2)}</pre>
                                    </div>
                                  ) : log.status === 'error' ? (
                                    <div className="bg-red-950/35 border border-red-900/60 p-3 rounded-xl text-red-400 max-h-40 overflow-y-auto select-text">
                                      <span className="font-extrabold text-[10px] uppercase block mb-1">
                                        Exception lancée :
                                      </span>
                                      {log.error || '[Erreur vide ou déconnexion interrompue]'}
                                    </div>
                                  ) : (
                                    <div className="flex items-center gap-2 text-stone-500 italic py-2">
                                      <RefreshCw size={14} className="animate-spin text-stone-400" />
                                      <span>En attente du retour de l'API d'intelligence artificielle...</span>
                                    </div>
                                  )}
                                </div>
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
