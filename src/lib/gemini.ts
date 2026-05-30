import { Type } from '@google/genai';
import { Rubric, Assignment, GradingResult, ReferenceFile, GlobalInsights, AIAuthenticityReport } from '../types';
import { executeLLMRequest } from './llm';
import * as mammoth from 'mammoth';
import { extractTextFromPdf } from './pdfUtils';
import { isOdtFile, extractTextFromOdt } from './odtUtils';

const generateId = () => {
  try {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
      return crypto.randomUUID();
    }
  } catch (e) {}
  return Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
};

export function setCustomApiKey(key: string) {
  // Now handled correctly by llm.ts and localStorage directly
}

export async function generateRubricFromSubject(
  subject: string,
  file?: ReferenceFile,
  classLevel?: string,
  targetPoints?: number,
  rubricFileType?: 'subject' | 'corrigé' | 'combined' | 'auto'
): Promise<Rubric> {
  const schema = {
    type: Type.OBJECT,
    properties: {
      title: { type: Type.STRING },
      classLevel: { type: Type.STRING, description: "Niveau de la classe ou formation déduit ou fourni" },
      totalPoints: { type: Type.INTEGER },
      detectedDocumentType: { 
        type: Type.STRING, 
        enum: ["subject", "corrigé", "combined"],
        description: "Type de document de référence détecté : 'subject' (sujet vierge), 'corrigé' (corrigé seul), ou 'combined' (sujet et corrigé combinés)."
      },
      criteria: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            name: { type: Type.STRING },
            description: { type: Type.STRING },
            maxPoints: { type: Type.INTEGER }
          },
          required: ["name", "description", "maxPoints"]
        }
      }
    },
    required: ["title", "totalPoints", "criteria", "detectedDocumentType"]
  };

  const sysInstruction = classLevel ? `Tu es un expert pédagogique. Tu dois créer un barème adapté au niveau : ${classLevel}.` : `Tu es un expert pédagogique.`;
  
  let targetPrompt = "";
  if (targetPoints && targetPoints > 0) {
    targetPrompt = `\n\nCONTRAINTE STRICTE DE NOTATION : Le barème DOIT obligatoirement faire un total cumulé de exactement ${targetPoints} points. La somme des "maxPoints" de tous les critères créés DOIT être strictement égale à ${targetPoints}. Choisis des coefficients de points logiques et équilibrés pour chaque critère ou exercice pour que leur somme atteigne exactement ${targetPoints}. Le champ globale "totalPoints" de ta réponse DOIT également être égal à ${targetPoints}.`;
  }

  let fileTypeDescription = "un document dont tu dois d'abord déduire la nature";
  if (rubricFileType === "subject") {
    fileTypeDescription = "un énoncé de sujet vierge (sans réponses incluses)";
  } else if (rubricFileType === "corrigé") {
    fileTypeDescription = "un corrigé de référence (contenant les réponses attendues et idéalement le barème officiel)";
  } else if (rubricFileType === "combined") {
    fileTypeDescription = "un sujet et un corrigé combinés (contenant à la fois les énoncés des questions et leurs solutions)";
  }

  let prompt = `Voici l'élément de référence fourni pour ce devoir (${fileTypeDescription}) : 
"${subject}". 

Analyse ce document en profondeur.`;

  if (!rubricFileType || rubricFileType === "auto") {
    prompt += `
🎯 DÉTECTION AUTOMATIQUE DE LA NATURE DU DOCUMENT :
Analyse attentivement le document et détermine sa nature :
1. S'il contient majoritairement des questions sans leurs réponses types rédigées, classe-le en temps que "Sujet vierge" et renvoie la valeur "subject" pour "detectedDocumentType".
2. S'il ne contient quasiment que des réponses, solutions ou le barème sans le texte complet des énigmes ou consignes, classe-le comme "Corrigé seul" et renvoie la valeur "corrigé" pour "detectedDocumentType".
3. S'il contient à la fois les énoncés des questions et leurs solutions rédigées types, classe-le comme "Sujet et Corrigé combinés" et renvoie la valeur "combined" pour "detectedDocumentType".

🎯 EN FONCTION DE CETTE DÉTECTION :
- Si "subject" : Évalue la logique des questions posées et compose un barème équilibré adapté.
- Si "corrigé" : Repère les vraies réponses types attendues pour concevoir directement des critères de barème rigoureux correspondant aux solutions fournies.
- Si "combined" : Analyse et extrait les questions posées ainsi que leurs solutions rédigées types pour concevoir un barème optimal basé sur les deux aspects.`;
  } else if (rubricFileType === "corrigé") {
    prompt += `\n🎯 CE DOCUMENT EST UN CORRIGÉ. Repère les vraies réponses types attendues pour concevoir directement des critères de barème rigoureux correspondant aux solutions officielles fournies dans le document.`;
  } else if (rubricFileType === "combined") {
    prompt += `\n🧬 CE DOCUMENT CONTIENT À LA FOIS LE SUJET ET LE CORRIGÉ. Analyse et extrait les questions posées ainsi que leurs solutions rédigées types pour concevoir un barème optimal basé sur les deux aspects.`;
  } else {
    prompt += `\n📐 CE DOCUMENT EST UN ÉNONCÉ DE SUJET VIERGE. Évalue la logique des questions posées et compose un barème équilibré adapté pour évaluer l'élève sur ces questions d'examen.`;
  }

  prompt += `
Crée un barème de notation équilibré adapté au programme et aux exigences du niveau ciblé.${targetPrompt}
Donne un titre, le total des points, et une liste de critères précis.
COHÉRENCE DU NOMMAGE : L'interface affiche le nom des critères. Sois extrêmement rigoureux et harmonieux dans le nommage des critères. Ne mélange pas les formats (ex: choisis un format de préfixe conventionnel et garde le partout : 'Exercice 1', 'Question 2' ou 'Compétence 1', etc).
CONCIS : Sois précis dans les descriptions mais ne fais pas de descriptions trop longues.`;

  const shouldSendAttachment = file && !['text/html', 'text/plain'].includes(file.mimeType);
  const parsed = await executeLLMRequest(sysInstruction, prompt, schema, shouldSendAttachment ? [file] : []);
  
  parsed.criteria = parsed.criteria.map((c: any) => ({
    ...c,
    id: generateId()
  }));

  parsed.referenceDocumentType = (rubricFileType && rubricFileType !== 'auto') ? rubricFileType : (parsed.detectedDocumentType || 'subject');

  return parsed as Rubric;
}

export async function refineRubric(
  currentRubric: Rubric,
  instructions: string,
  history: { role: 'user' | 'assistant'; content: string }[] = [],
  subject?: string,
  abortSignal?: AbortSignal
): Promise<{rubric: Rubric, message: string}> {
  const schema = {
    type: Type.OBJECT,
    properties: {
      rubric: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          totalPoints: { type: Type.INTEGER },
          criteria: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING, description: "Conserver l'ancien ID si le critère existe déjà, sinon générer une nouvelle chaîne de caractères unique." },
                name: { type: Type.STRING },
                description: { type: Type.STRING },
                maxPoints: { type: Type.INTEGER }
              },
              required: ["id", "name", "description", "maxPoints"]
            }
          }
        },
        required: ["title", "totalPoints", "criteria"]
      },
      message: { type: Type.STRING, description: "Message ou conseil de l'IA pour le professeur." }
    },
    required: ["rubric", "message"]
  };

  const sysInstruction = `Tu es un expert pédagogique. Un professeur te demande de modifier un barème existant ou te demande conseil à son sujet. Exprime-toi dans un français irréprochable et naturel.`;
  
  let prompt = "";
  
  if (subject && subject.trim()) {
    prompt += `📌 ÉNONCÉ / CONTEXTE DU DEVOIR ORIGINAL :
"${subject.trim()}"

---

`;
  }
  
  prompt += `📌 BARÈME ACTUEL À PARTIR DUQUEL MODIFIER :
${JSON.stringify(currentRubric, null, 2)}

---

`;

  if (history && history.length > 0) {
    prompt += `📌 HISTORIQUE DE LA CONVERSATION :
Le professeur a déjà formulé des consignes ou posé des questions au sujet de ce barème dans cette discussion :
${history.map(msg => `${msg.role === 'user' ? 'PROFESSEUR' : 'ASSISTANT'}: ${msg.content}`).join("\n")}

---

`;
  }

  prompt += `📌 NOUVELLE INSTRUCTION OU QUESTION DU PROFESSEUR :
"${instructions}"

---

Critères importants à respecter STRICTEMENT :
- CONCISION ABSOLUE : Rédige un 'message' TRÈS COURT (2-3 phrases maximum) pour que l'interface soit extrêmement dynamique et réagisse vite.
- ORTHOGRAPHE ET SYNTAXE IMPECCABLES : Rédige dans un français parfait et fluide. N'oublie jamais de lettres ou d'abréger de manière incorrecte (par exemple, écris toujours "Le barème" et JAMAIS "L barème").
- COHÉRENCE DU NOMMAGE : L'interface affiche le nom des critères. Sois extrêmement rigoureux et harmonieux dans le nommage des critères. Ne mélange pas les formats (ex: ne passe pas de 'Questions 1 à 3' à 'Question 1 (Partie III)'). Choisis une logique de nommage unifiée et applique-la à tous les critères.
- CONTEXTUALISATION & QUESTIONS : Tiens compte de l'énoncé du devoir et de l'historique complet si fournis. Si le professeur te pose des questions de suivi (ex : "pourquoi ce n'est pas sur 20 ?", "est-ce possible d'ajouter ceci ?"), apporte une explication naturelle et bienveillante directe dans 'message', tout en appliquant la mise à jour correspondante dans le barème.
- Si le professeur demande une modification, ajuste le barème scrupuleusement.
- Le champ 'message' doit contenir ta réponse directement adressée au professeur (ton professionnel et bienveillant).
- Assure-toi que le "totalPoints" soit un entier correspondant exactement à la somme des "maxPoints". Si le professeur demande de passer le barème sur un certain nombre de points (ex: 20 points), tu DOIS redistribuer les points de façon intelligente et logique pour chaque critère pour que le total final soit exactement égal à ce nombre demandé.`;

  const parsed = await executeLLMRequest(sysInstruction, prompt, schema, [], abortSignal);
  
  parsed.rubric.criteria = parsed.rubric.criteria.map((c: any) => ({
    ...c,
    id: c.id || generateId()
  }));

  const finalRubric = {
    ...parsed.rubric,
    classLevel: currentRubric.classLevel
  } as Rubric;

  return { rubric: finalRubric, message: parsed.message as string };
}

export async function regenerateFeedback(assignment: Assignment, rubric: Rubric): Promise<Partial<GradingResult>> {
  if (!assignment.result) {
    throw new Error("No previous result found to regenerate feedback for.");
  }

  const schema = {
    type: Type.OBJECT,
    properties: {
      pedagogicalFeedback: { 
        type: Type.OBJECT,
        properties: {
          globalScore: { type: Type.STRING, description: "Un résumé très bref de l'impression globale, en 1 phrase. INTERDICTION STRICTE de citer de note chiffrée ou ratio (ex: pas de '15/20', '60/100', etc.)." },
          strengths: { type: Type.ARRAY, items: { type: Type.STRING }, description: "2 à 3 points forts de la copie." },
          improvements: { type: Type.ARRAY, items: { type: Type.STRING }, description: "2 à 3 pistes d'amélioration concrètes." },
          detailedCorrection: { type: Type.STRING, description: "Un court résumé de correction de l'évaluation." }
        },
        required: ["globalScore", "strengths", "improvements", "detailedCorrection"]
      },
      teacherNotes: { type: Type.STRING, description: "Bilan diagnostique de correction & notes de suivi privé complet pour l'enseignant. Un compte rendu unique, complet et constructif des points bloquants, des réussites du devoir, du contexte de correction et des alertes de l'élève. INTERDICTION STRICTE d'indiquer la note globale chiffrée ou des ratios." }
    },
    required: ["pedagogicalFeedback", "teacherNotes"]
  };

  const sysInstruction = `Tu es un professeur collégial expérimenté. Un professeur vient de modifier (outrepasser) manuellement la note d'un élève sur certains critères de son devoir.`;
  const prompt = `Ton objectif est de régénérer le 'Retour pour l'élève' (pedagogicalFeedback) et le 'Bilan enseignant' (teacherNotes) pour qu'ils soient PARFAITEMENT ALIGNÉS avec ces nouvelles notes manuellement attribuées, afin d'éviter toute contradiction et d'apporter un diagnostic de correction fusionné complet.

NOTE PROVISOIRE TOTALE ACTUELLE: ${assignment.result.totalGrade} / ${rubric.totalPoints}

DÉTAIL DES NOTES PAR CRITÈRE (MODIFIÉES):
${JSON.stringify(assignment.result.criteriaScores.map(c => ({
  criterion: c.criterionName,
  points: `${c.awardedPoints} / ${rubric.criteria.find(r => r.id === c.criterionId)?.maxPoints}`,
  previousAIComment: c.comment
})), null, 2)}

INSTRUCTIONS DE RÉDACTION :
1. pedagogicalFeedback : Rédige une appréciation globale qualitative pour l'élève correspondant aux scores ci-dessus (avec points forts et pistes d'amélioration). Sa 'detailedCorrection' sert de court résumé pour le professeur. Ne mentionne pas de notes globales ou de pourcentages en texte (l'app les gère et les affiche de manière autonome).
2. teacherNotes : Rédige un unique diagnostic approfondi de correction et des notes de suivi privé très qualitatifs et complets pour le professeur (fusion des réussites, failles méthodologiques, blocages et alertes).`;

  const result = await executeLLMRequest(sysInstruction, prompt, schema, []);
  
  const provider = localStorage.getItem('edugrade_ai_provider') || 'gemini';
  const model = localStorage.getItem('edugrade_ai_model') || 'gemini-3.5-flash';
  result.gradedAt = new Date().toISOString();
  result.aiModelUsed = `${provider} - ${model}`;

  if (result._promptTokens !== undefined) result.tokensPrompt = result._promptTokens;
  if (result._completionTokens !== undefined) result.tokensCompletion = result._completionTokens;
  if (result._totalTokens !== undefined) result.tokensTotal = result._totalTokens;
  if (result._durationMs !== undefined) result.executionDurationMs = result._durationMs;

  return result;
}

function checkIsDocx(file?: { name?: string; mimeType?: string; data?: string } | null) {
  if (!file || !file.data) return false;
  if (file.mimeType === "text/html" || file.mimeType === "text/plain") return false;
  if (
    file.name?.toLowerCase().endsWith(".odt") ||
    file.mimeType === "application/vnd.oasis.opendocument.text" ||
    file.mimeType === "application/x-odt"
  ) {
    return false;
  }
  if (file.mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") return true;
  if (file.data.trim().substring(0, 15).startsWith("UEsDB") && !file.name?.toLowerCase().endsWith(".odt")) return true;
  if (file.name?.toLowerCase().endsWith(".docx")) {
    const trimmed = file.data.trim();
    // HTML in Base64 often starts with PCFET0NUWVA, PGh0bWwg or similar, or when decoded starts with '<'
    if (trimmed.startsWith("<") || trimmed.startsWith("PCFETM") || trimmed.startsWith("PGh0bW")) return false;
    return true;
  }
  return false;
}

export async function gradeAssignmentSinglePass(assignment: Assignment, rubric: Rubric, rubricFile?: ReferenceFile, extractHighlightsOverride?: boolean, isReviewMode?: boolean, abortSignal?: AbortSignal): Promise<GradingResult> {
  const extractHighlightsInput = extractHighlightsOverride !== undefined  
    ? extractHighlightsOverride 
    : (typeof localStorage !== 'undefined' && localStorage.getItem('edugrade_extract_highlights') !== 'false');

  let referenceSubjectText = "";
  if (rubricFile && rubricFile.data) {
    if (rubricFile.mimeType === "application/pdf") {
      try {
        referenceSubjectText = await extractTextFromPdf(rubricFile.data);
      } catch (err) {
        console.error("Error extracting text from PDF rubricFile:", err);
        referenceSubjectText = "[Échec de l'extraction de texte du PDF de référence]";
      }
    } else if (isOdtFile(rubricFile)) {
      try {
        const binaryString = atob(rubricFile.data);
        const bytes = new Uint8Array(binaryString.length);
        for (let i = 0; i < binaryString.length; i++) {
          bytes[i] = binaryString.charCodeAt(i);
        }
        const arrayBuffer = bytes.buffer;
        const odtResult = await extractTextFromOdt(arrayBuffer);
        referenceSubjectText = odtResult.text;
      } catch (err) {
        console.error("Error preprocessing ODT rubricFile:", err);
        referenceSubjectText = "[Échec de l'extraction de texte du ODT de référence]";
      }
    } else if (checkIsDocx(rubricFile)) {
      try {
        const binaryString = atob(rubricFile.data);
        const bytes = new Uint8Array(binaryString.length);
        for (let i = 0; i < binaryString.length; i++) {
          bytes[i] = binaryString.charCodeAt(i);
        }
        const arrayBuffer = bytes.buffer;
        const textResult = await mammoth.extractRawText({ arrayBuffer });
        referenceSubjectText = textResult.value;
      } catch (err) {
        console.error("Error preprocessing DOCX rubricFile:", err);
        referenceSubjectText = "[Échec de l'extraction de texte du DOCX de référence]";
      }
    } else {
      try {
        const binStr = atob(rubricFile.data);
        const bytes = new Uint8Array(binStr.length);
        for (let i = 0; i < binStr.length; i++) {
          bytes[i] = binStr.charCodeAt(i);
        }
        let text = new TextDecoder().decode(bytes);
        if (rubricFile.mimeType === "text/html") {
          text = text.replace(/<[^>]*>/g, ' ');
        }
        referenceSubjectText = text;
      } catch (e) {
        referenceSubjectText = "[Aucun texte lisible décodé du sujet de référence]";
      }
    }
  }

  // Limite stricte de caractères pour éviter l'erreur de quantité de données / token limit
  const MAX_REF_CHARACTERS = 12000;
  if (referenceSubjectText && referenceSubjectText.length > MAX_REF_CHARACTERS) {
    referenceSubjectText = referenceSubjectText.substring(0, MAX_REF_CHARACTERS) + "\n... [Sujet de référence tronqué pour préserver la limite et optimiser la vitesse de gestion] ...";
  }

  let activeAttachedFile = assignment.attachedFile;
  if (assignment.attachedFile && assignment.attachedFile.data) {
    const isDocx = checkIsDocx(assignment.attachedFile);
    const isOdt = isOdtFile(assignment.attachedFile);
    if (isOdt) {
      try {
        const binaryString = atob(assignment.attachedFile.data);
        const bytes = new Uint8Array(binaryString.length);
        for (let i = 0; i < binaryString.length; i++) {
          bytes[i] = binaryString.charCodeAt(i);
        }
        const arrayBuffer = bytes.buffer;
        const odtResult = await extractTextFromOdt(arrayBuffer);
        const base64Html = btoa(unescape(encodeURIComponent(odtResult.html)));
        activeAttachedFile = {
          name: assignment.attachedFile.name,
          mimeType: "text/html",
          data: base64Html
        };
      } catch (err) {
        console.error("Error preprocessing attachedFile ODT in gradeAssignment:", err);
      }
    } else if (isDocx) {
      try {
        const binaryString = atob(assignment.attachedFile.data);
        const bytes = new Uint8Array(binaryString.length);
        for (let i = 0; i < binaryString.length; i++) {
          bytes[i] = binaryString.charCodeAt(i);
        }
        const arrayBuffer = bytes.buffer;
        const htmlResult = await mammoth.convertToHtml({ arrayBuffer });
        const cleanedHtml = htmlResult.value.replace(/src=["']data:image\/[^"';]+;base64,[^"']+["']/gi, 'src="" alt="[Image]"');
        const base64Html = btoa(unescape(encodeURIComponent(cleanedHtml)));
        activeAttachedFile = {
          name: assignment.attachedFile.name,
          mimeType: "text/html",
          data: base64Html
        };
      } catch (err) {
        console.error("Error preprocessing attachedFile in gradeAssignment:", err);
      }
    }
  }

  const criterionItemProperties: any = {
    analyticalVerification: {
      type: Type.STRING,
      description: isReviewMode
        ? "ARBITRAGE DE RELECTURE & INSPECTION PAS À PAS (CHAIN OF THOUGHT) : 1) PREMIÈRE PASSE : Rappelle l'énoncé de la question et ce que l'élève a répondu. 2) ARBITRAGE CRITIQUE : Ré-examine précisément s'il y a un décalage d'OCR ou un synonyme conceptuel valide. Justifie s'il convient de pardonner les petits écarts si le sens scientifique est préservé, et attribue le score final de manière 100% juste et bienveillante."
        : "ANALYSE CRITIQUE ÉTAPE PAR ÉTAPE (CHAIN OF THOUGHT) : Rédige obligatoirement une vérification analytique rigoureuse pour ce critère en français : 1) Rappelle textuellement l'énoncé d'origine (ou question) et les mots ou notions attendus. 2) Extrais mot-à-mot ce que l'élève a écrit. 3) Compare de manière objective pour repérer si la notion/mot clé est présent(e) (même si l'élève a supprimé ou remplacé des pointillés d'origine !). 4) Détermine précisément si le sens scientifique et physique est valide."
    },
    criterionId: { type: Type.STRING, description: "L'ID exact du critère tel qu'indiqué dans le barème JSON." },
    criterionName: { type: Type.STRING },
    awardedPoints: { type: Type.NUMBER },
    comment: { type: Type.STRING },
    associatedQuotes: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: extractHighlightsInput
        ? "Liste de 1 à 3 phrases, calculs ou de courts extraits textuels exacts (mot-à-mot) trouvés de manière identique dans la copie de l'élève en rapport direct avec ce critère spécifique, pour justifier la note ou l'évaluation. Retourne un tableau vide s'il n'y a pas d'extrait pertinent rédigé par l'élève."
        : "Laisse TOUJOURS ce tableau vide puisqu'il n'y a aucun extrait pertinent à surligner (surlignage désactivé)."
    }
  };

  const criterionItemRequired = ["analyticalVerification", "criterionId", "criterionName", "awardedPoints", "comment", "associatedQuotes"];

  const properties: any = {
    extractedStudentName: { type: Type.STRING, description: "Nom exact de l'élève ou des élèves trouvés sur la copie ou déduits (ex: 'Jean Dupont' ou 'Rose Lhopital-Losch & Camille')." },
    totalGrade: { type: Type.NUMBER, description: "Estimation de la note totale obtenue par l'élève. (Sera recalculée par l'application à partir des criteriaScores pour garantir la cohérence mathématique)." },
    pedagogicalFeedback: { 
      type: Type.OBJECT,
      properties: {
        globalScore: { type: Type.STRING, description: "Un résumé très bref et encourageant de l'impression globale en 1 phrase. INTERDICTION STRICTE de citer le moindre chiffre de note, score, ratio ou pourcentage global (pas de 'X/20', pas de 'Y/100', pas de 'Z%') car la note chiffrée finale est ajoutée dynamiquement par l'application." },
        strengths: { type: Type.ARRAY, items: { type: Type.STRING }, description: "2 à 3 points forts de la copie." },
        improvements: { type: Type.ARRAY, items: { type: Type.STRING }, description: "2 à 3 pistes d'amélioration concrètes." },
        detailedCorrection: { type: Type.STRING, description: "Un court résumé de correction succinct de l'évaluation destiné au professeur." }
      },
      required: ["globalScore", "strengths", "improvements", "detailedCorrection"]
    },
    teacherNotes: { type: Type.STRING, description: "Bilan diagnostique de correction & notes de suivi privé complet de l'enseignant. Un compte rendu unique, complet et constructif des points bloquants, des réussites, du contexte de correction et des alertes d'authenticité de l'élève. INTERDICTION STRICTE d'indiquer la note globale chiffrée ou des ratios." },
    aiProbability: { type: Type.INTEGER, description: "Probabilité (0-100) que le texte soit écrit par une IA" },
    confidenceScore: { type: Type.STRING, enum: ['high', 'medium', 'low'], description: "Indicateur de fiabilité / Confiance en ta propre correction." },
    confidenceReason: { type: Type.STRING, description: "Justification du score de confiance choisi." },
    criteriaScores: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: criterionItemProperties,
        required: criterionItemRequired
      }
    }
  };

  const required = ["totalGrade", "pedagogicalFeedback", "teacherNotes", "aiProbability", "criteriaScores"];

  if (extractHighlightsInput) {
    properties.detectedStudentAnswers = {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: "Liste de TOUTES les phrases, formules, de courts extraits ou morceaux de phrases rédigés spécifiquement par l'élève (exactes chaînes de caractères mot-à-mot de la copie). EXCLUS absolument le nom de l'élève, son prénom, la date, le niveau, la matière ou les mots-clés du fichier, ainsi que les libellés de consignes pré-saisis ('Nom :', 'Prénom :', 'Classe :', 'Exercice 1 :') et l'énoncé brut pour ne pas parasiter le surlignage."
    };
    required.push("detectedStudentAnswers");
  }

  const schema = {
    type: Type.OBJECT,
    properties,
    required
  };

  const baseProf = rubric.classLevel 
    ? `Tu es un professeur de niveau ${rubric.classLevel} extrêmement expérimenté, rigoureux, attentif au moindre détail et doué d'une patience pédagogique exemplaire.`
    : `Tu es un professeur collégial extrêmement expérimenté, rigoureux, attentif au moindre détail et doué d'une patience pédagogique exemplaire.`;
  
  let sysInstruction = baseProf +
    ` Évalue de façon incroyablement précise cette copie d'élève en utilisant le barème fourni, sans commettre d'erreur logique ou de jugement hâtif. ` +
    `En tant qu'expert pédagogique, tu maîtrises parfaitement la correction des exercices de type "textes à trous" (complétions de phrases), "QCM", "formules" ou "calculs". ` +
    `Tu analyses intelligemment les réponses d'élèves en te basant sur le SENS PHYSIQUE et SCIENTIFIQUE ou la cohérence logique globale plutôt que sur des expressions littérales figées. ` +
    `Tu es très indulgent avec les petits écarts d'OCR ou de transcription (ex: apostrophe d' manquante ou inversée, minuscules/majuscules, virgules superflues, ou variations de ponctuation) si la notion sous-jacente est manifestement comprise d'après le contexte.`;

  if (isReviewMode) {
    sysInstruction = (rubric.classLevel
      ? `Tu es un inspecteur d'académie de niveau ${rubric.classLevel} extrêmement rigoureux, juste, doué d'une haute autorité d'impartialité et d'une bienveillance exemplaire.`
      : `Tu es un inspecteur d'académie extrêmement rigoureux, juste, doué d'une haute autorité d'impartialité et d'une bienveillance exemplaire.`) +
      ` Ta mission est de réaliser une correction d'élite de haute précision doublée d'un ARBITRAGE DE RELECTURE CRITIQUE ET APPROFONDI. ` +
      `Tu maîtrises parfaitement la correction de devoir et l'analyse de copies (même avec transcription OCR de scans/photos). ` +
      `Tu analyses le fond avec minutie : fonde ton évaluation sur la cohérence logique globale, le SENS PHYSIQUE ou SCIENTIFIQUE plutôt que sur une expression textuelle rigide ou figée de l'énoncé d'origine.` +
      ` Tu traques de manière obsessionnelle toute omission d'OCR ou de saut de ligne : s'il s'avère qu'une réponse valide est présente sous une autre forme, est décalée ou contient des variations de ponctuation, tu l'identifies et réajustes la note. ` +
      `Pour chaque critère, effectue une critique de relecture pas-à-pas approfondie sous le champ 'analyticalVerification' avant d'attribuer les points d'évaluation finaux.`;
  }
  
  let prompt = `BARÈME:
${JSON.stringify({ title: rubric.title, classLevel: rubric.classLevel, totalPoints: rubric.totalPoints, criteria: rubric.criteria }, null, 2)}

${rubric.teacherInstructions ? `INSTRUCTIONS DE CORRECTION SPÉCIFIQUES DU PROFESSEUR :\n${rubric.teacherInstructions}\n⚠️ Tu DOIS impérativement appliquer et respecter ces consignes spécifiques lors de ta correction.\n` : ''}
NOM DE FICHIER D'ORIGINE : ${activeAttachedFile?.name || assignment.studentName}
⚠️ NOTE IMPORTANTE SUR LE NOM DE FICHIER : Ce nom de fichier contient parfois la matière, la classe ou des termes techniques, mais il contient très souvent aussi le prénom et le nom de l'élève (par exemple 'DOUILLOT DARDENNE_Kylian_Capture...'). Si aucun prénom ni nom d'élève n'est spécifié directement ET explicitement dans le contenu même de la copie, tu DOIS analyser très attentivement ce NOM DE FICHIER D'ORIGINE pour en extraire proprement le nom et prénom de l'élève (en nettoyant les termes parasites comme la classe, la matière, 'capture d'écran', dates ou heures) et l'utiliser comme valeur pour 'extractedStudentName'.
`;

  const referenceDocType = rubric.referenceDocumentType || 'subject';
  const usePremiumDiffing = !!referenceSubjectText;

  if (usePremiumDiffing && referenceSubjectText) {
    prompt += `\n\n📌 MODE COMPARATIF PREMIUM ACTIVÉ (DOUBLE-COPIE) :`;
    if (referenceDocType === 'corrigé') {
      prompt += `
Tu as reçu le CORRIGÉ DE RÉFÉRENCE ci-dessous sous forme de texte brut pour comparaison critique directe.
Corrigé officiel de référence d'origine :
--- DÉBUT DE LA RÉFÉRENCE ---
${referenceSubjectText}
--- FIN DE LA RÉFÉRENCE ---

RÈGLES DE DOUBLE-COPIE SUR CORRIGÉ :
- Utilise ce corrigé comme STANDARD DE VÉRITÉ ABSOLU pour l'évaluation.
- Compare ce que rédigé l'élève aux solutions attendues décrites dans le corrigé fourni.
- Sauf si le corrigé ou l'enseignant prescrit une tolérance stricte, sois encourageant : accorde l'intégralité des points pour toute réponse équivalente sur le fond, exprimée de manière synonyme ou logique (indulgence en synonymie et vocabulaire connexe).
- Dans le tableau 'detectedStudentAnswers' et 'associatedQuotes', n'extrais que ce que l'élève a complété ou rédigé de sa propre main.`;
    } else if (referenceDocType === 'combined') {
      prompt += `
Tu as reçu le document SUJET + CORRIGÉ de référence ci-dessous sous forme de texte brut pour comparaison critique directe.
Sujet et corrigé officiel de référence d'origine :
--- DÉBUT DE LA RÉFÉRENCE ---
${referenceSubjectText}
--- FIN DE LA RÉFÉRENCE ---

RÈGLES DE DOUBLE-COPIE SUR SUJET ET CORRIGÉ COMBINÉ :
- Analyse ce document pour identifier les énoncés de questions et les solutions associées répertoriées dans le document de référence.
- Compare ce que rédigé l'élève aux solutions types trouvées dans le corrigé pour attribuer les scores.
- Sauf indication contraire du barème, applique une marge de tolérance bienveillante : si le fond scientifique de la réponse de l'élève est juste, accorde la totalité des points même si la formulation diffère.
- Dans le tableau 'detectedStudentAnswers' et 'associatedQuotes', n'extrais que ce que l'élève a complété ou rédigé de sa propre main, en ignorant les énoncés fixes de questions.`;
    } else {
      prompt += `
Tu as reçu le sujet d'examen vierge d'origine fourni ci-dessous sous forme de texte brut pour comparaison analytique directe.
Sujet de référence d'origine :
--- DÉBUT DU SUJET DE RÉFÉRENCE ---
${referenceSubjectText}
--- FIN DU SUJET DE RÉFÉRENCE ---

RÈGLES DE DOUBLE-COPIE SUR SUJET :
- Compare la copie de l'élève (fournie en pièce jointe ou transcrite ci-après) au sujet d'origine ci-dessus.
- Sépare très distinctement le contenu qui provient du sujet d'origine (les consignes fixes, les énoncés de questions) de tout ce que l'élève a complété ou rédigé de sa propre main.
- Évalue et note STRICTEMENT les ajouts rédigés de l'élève de manière constructive.
- Dans le tableau 'detectedStudentAnswers' et dans les listes 'associatedQuotes' de chaque critère, n'extrais de la copie de l'élève QUE des phrases/mots qu'il a rédigés lui-même, et non les questions de l'énoncé de référence (cela évite le faux surlignage de l'énoncé).`;
    }

    prompt += `

DÉVELOPPEMENT DE LA COPIE DE L'ÉLÈVE (Transcription brute pour référence) :
${assignment.content}`;
  } else {
    prompt += `\n\nDONNÉES DU DEVOIR ET DE LA COPIE :
${assignment.content}`;
  }

  prompt += `\n\nInstructions de correction :
1. Analyse la copie (qui peut être un texte libre, un document PDF, un scan ou un OCR de questionnaire avec des réponses à trous). Identifie bien ce qui relève de l'énoncé et ce qui est la réponse de l'élève.
   Extrais également le ou les prénoms et noms de l'élève ou des élèves (travail individuel ou binôme/équipe). Analyse très attentivement les entêtes et bas de page du devoir (notamment la section '[ENTÊTES & PIEDS DE PAGE]' si présente).
   ⚠️ RÈGLES DE DÉDUCTION DES NOMS DE L'ÉLÈVE (TRÈS STRICTES POUR ÉVITER LES ERREURS ET LE BLABLA) :
   - Un binôme/équipe est avéré soit par un symbole de coordination explicite (ex: '&', 'et', '+', 'avec') séparant les noms, soit si plusieurs noms propres distincts d'élèves sont listés clairement l'un à côté de l'autre ou l'un en dessous de l'autre/sur des lignes successives.
   - Ne confonds jamais un prénom et un nom de famille pour créer un binôme fictif !
   - Évite absolument les doublons et répétitions absurdes. Combine proprement les noms de manière concise et naturelle (ex: 'Rose LHOPITAL-LOSCH & Camille').
   - Élimine SCRUPULEUSEMENT de la valeur extraite tout mot parasite comme le sujet du devoir ou la classe. Le champ 'extractedStudentName' ne doit contenir QUE le ou les noms propres bien formatés.
   - S'il n'y a qu'un élève, extrais simplement son nom propre.
   - Si aucun prénom ni nom d'élève n'apparait dans le texte de la copie elle-même, tu DOIS utiliser le NOM DE FICHIER D'ORIGINE pour en extraire le prénom et le nom (par exemple, pour un fichier nommé 'DOUILLOT DARDENNE_Kylian_Capture d'écran...', tu devras retourner 'Kylian DOUILLOT DARDENNE'). Ne retourne JAMAIS de valeurs génériques de non-détection comme 'Non Renseigné' ou 'Inconnu' si des noms de personnes sont identifiables dans le nom de fichier.
2. Évalue rigoureusement chaque critère du barème un à un dans 'criteriaScores' (sois extrêmement précis, analyse les réponses de l'élève en profondeur et applique le barème à la lettre de manière logique et juste, autorise les demi-points si justifié). Le total final du devoir sera mathématiquement calculé par l'application pour être 100% logique avec les points attribués critère par critère.
   ⚠️ DIRECTIVES DE FIABILITÉ CRITIQUES POUR L'ÉVALUATION DES EXERCICES / TEXTES À TROUS & OCR :
   - IDENTIFICATION DES TROUS COMPLÉTÉS : Pour les exercices de type "texte à trous" (phrases à compléter d'après une liste de mots), compare l'énoncé d'origine (du barème) et le texte de l'élève. L'élève remplace des pointillés (ex: '.......' ou '….......') par ses mots. Ne cherche PAS les pointillés eux-mêmes dans la copie de l'élève ! L'élève les supprime pour insérer ses réponses. Par exemple, si l'énoncé est "La lumière …........ cette ….......... jusqu'au ............ ." et que l'élève écrit "La lumière transporte cette énergie jusqu'au récepteur .", alors les trois mots "transporte", "énergie" et "récepteur" sont parfaitement PRÉSENTS, bien placés et corrects ! Il est strictement interdit de prétendre qu'un mot est manquant (comme prétendre faussement que 'énergie' est manquant) sous prétexte que les pointillés ont disparu dans le texte rédigé par l'élève ou que le mot est placé à côté de mots fixes de l'énoncé (comme dans "cette énergie").
   - SENS PHYSIQUE & COHÉRENCE SCIENTIFIQUE : Vérifie toujours l'exactitude du sens physique/scientifique global de la réponse de l'élève. Par exemple, une source de lumière transforme une forme d'énergie (électrique, chimique, thermique) en énergie lumineuse. C'est le sens physique fondamental. Si la combinaison de l'élève respecte ce sens (même si la mise en forme ou l'ordre exact est bizarre), alors sa réponse est 100% correcte. Ne prétends pas que 'électrique' ou 'lumineuse' sont mal placés s'ils sont dans les bons membres de phrase !
   - INDULGENCE ET TOLÉRANCE CONSTRUCTIVE : Sois très bienveillant avec les fautes de frappe ou les petits oublis grammaticaux : par exemple, si l'élève écrit 'énergie' au lieu de 'd'énergie' (or 'energie' sans accent), ou s'il y a un décalage de virgule ou de parenthèse, ne le pénalise pas si la compréhension du concept scientifique ou de la notion est évidente.
   - ANALYSE PAS À PAS : Pour chaque critère, utilise le champ 'analyticalVerification' pour récapituler l'énoncé, repérer la réponse exacte écrite par l'élève, et confronter mot-par-mot ce qui est demandé et ce qui est fourni. N'évalue le score et ne rédige le commentaire qu'APRÈS avoir fait cette analyse rigoureuse.
3. Rédige un retour pédagogique ciblé pour l'élève. (IMPORTANT : Sois très concis, 2 à 3 phrases encourageantes et qualitatives. Ne mentionne pas de score chiffré global, car l'application s'en charge). Remplis 'detailedCorrection' avec un court résumé pour référence.
4. Rédige un unique diagnostic approfondi de correction et des notes de suivi privé très qualitatifs et complets pour le professeur dans 'teacherNotes' (fusionnant le bilan diagnostique des réussites/blocages méthodologiques, l'analyse des failles, le contexte de correction et les points de vigilance didactique de l'élève).
5. Estime la probabilité (0-100) que les réponses aient été générées par une IA. Attention :
   - Pour un QCM, des réponses extrêmement courtes ou sans rédaction, retourne systématiquement 0 et mentionne dans les notes privées (teacherNotes) qu'il n'y a pas assez de matière textuelle pour évaluer l'authenticité.
   - Si l'élève fournit une réponse finale juste mais omet complètement le développement, retourne également 0 mais signale cette absence dans 'teacherNotes'.
${extractHighlightsInput
  ? "6. Donne un score et une justification ultra-brève (1 seule ligne maximum) pour CHAQUE critère du barème, et remplis 'associatedQuotes' avec les extraits exacts déduits pour ce critère."
  : "6. Donne un score et une justification ultra-brève (1 seule ligne maximum) pour CHAQUE critère du barème (laisse impérativement la liste 'associatedQuotes' vide)."
}
7. Évalue la fiabilité de ta correction 'high', 'medium', ou 'low' et justifie dans 'confidenceReason'.
${extractHighlightsInput 
  ? `8. Remplis le tableau 'detectedStudentAnswers' avec les phrases, formules, expressions ou réponses individuelles authentiquement saisies/fournies par l'élève dans sa copie (mot-à-mot, exactement identiques par rapport au texte original). Tu dois être extrêmement minutieux et lister séparément chaque morceau rédigé par l'élève. ⚠️ EXCLUS IMPÉRATIVEMENT les en-têtes pré-remplis et les paragraphes bruts de l'énoncé d'origine pour éviter tout faux surlignage.’`
  : `8. N'extrais aucun extrait textuel d'élève et retourne un tableau vide pour la liste 'detectedStudentAnswers'.`
}`;

  const shouldSendAttachment = activeAttachedFile && 
      !['text/html', 'text/plain'].includes(activeAttachedFile.mimeType);

  const filesToSend: ReferenceFile[] = [];
  if (shouldSendAttachment && activeAttachedFile) {
    filesToSend.push(activeAttachedFile);
  }

  const result = await executeLLMRequest(sysInstruction, prompt, schema, filesToSend, abortSignal);
  
  const provider = localStorage.getItem('edugrade_ai_provider') || 'gemini';
  const model = localStorage.getItem('edugrade_ai_model') || 'gemini-3.5-flash';
  result.gradedAt = new Date().toISOString();
  result.aiModelUsed = `${provider} - ${model}`;
  result.usedPremiumDiffing = usePremiumDiffing;
  result.usedReviewMode = !!isReviewMode;

  if (result._promptTokens !== undefined) result.tokensPrompt = result._promptTokens;
  if (result._completionTokens !== undefined) result.tokensCompletion = result._completionTokens;
  if (result._totalTokens !== undefined) result.tokensTotal = result._totalTokens;
  if (result._durationMs !== undefined) result.executionDurationMs = result._durationMs;

  // Recalcul déterministe de la note totale (totalGrade) par la somme des scores de critères
  if (result && result.criteriaScores && Array.isArray(result.criteriaScores)) {
    result.criteriaScores.forEach((score: any) => {
      if (typeof score.awardedPoints !== 'number' || isNaN(score.awardedPoints)) {
        score.awardedPoints = 0;
      }
    });
    const calculatedSum = result.criteriaScores.reduce((sum: number, score: any) => sum + (score.awardedPoints || 0), 0);
    result.totalGrade = parseFloat(calculatedSum.toFixed(2));
  }

  if (!result.detectedStudentAnswers) {
    result.detectedStudentAnswers = [];
  }

  return result;
}

export async function gradeAssignment(assignment: Assignment, rubric: Rubric, rubricFile?: ReferenceFile, abortSignal?: AbortSignal): Promise<GradingResult> {
  const correctionMode = typeof localStorage !== 'undefined'
    ? (localStorage.getItem('edugrade_correction_mode') || 'standard')
    : 'standard';

  const isReviewMode = correctionMode === 'review';

  // Run the unified Single Pass with self-criticism / arbitrage if review mode is requested
  const result = await gradeAssignmentSinglePass(assignment, rubric, rubricFile, undefined, isReviewMode, abortSignal);
  
  if (isReviewMode) {
    const provider = typeof localStorage !== 'undefined' ? (localStorage.getItem('edugrade_ai_provider') || 'gemini') : 'gemini';
    const model = typeof localStorage !== 'undefined' ? (localStorage.getItem('edugrade_ai_model') || 'gemini-3.5-flash') : 'gemini-3.5-flash';
    const modelDisplayName = model.replace("models/", "").replace("gemini-3.5-flash", "Gemini 3.5 Flash").replace("gemini-3.1-pro-preview", "Gemini 3.1 Pro");
    result.aiModelUsed = `${provider} - ${modelDisplayName}`;
  }
  
  return result;
}

export async function generateGlobalInsights(rubric: Rubric, assignments: Assignment[], subject?: string): Promise<GlobalInsights> {
  const schema = {
    type: Type.OBJECT,
    properties: {
      summary: { type: Type.STRING, description: "Bilan global de la classe ou de l'épreuve synthétisant le niveau de compréhension." },
      anomalies: { type: Type.ARRAY, items: { type: Type.STRING }, description: "3 à 5 points maximum (15-20 mots max par point) soulevant les questions mal comprises, erreurs récurrentes ou critères problématiques." },
      recommendations: { type: Type.ARRAY, items: { type: Type.STRING }, description: "3 à 5 conseils maximum (15-20 mots max par point) de réajustement pour l'année prochaine ou pour aider ceux en difficulté." },
      suggestedRubric: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          totalPoints: { type: Type.NUMBER },
          criteria: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING, description: "Doit conserver l'identifiant du critère d'origine modifié (ou un nouveau)." },
                name: { type: Type.STRING },
                description: { type: Type.STRING },
                maxPoints: { type: Type.NUMBER }
              },
              required: ["id", "name", "description", "maxPoints"]
            }
          }
        },
        required: ["title", "totalPoints", "criteria"],
        description: "Un nouveau barème ajusté si vous pensez que l'ancien était mal équilibré."
      }
    },
    required: ["summary", "anomalies", "recommendations"]
  };

  const sysInstruction = `Tu es un conseiller pédagogique expert. Ta mission est d'analyser les résultats d'une évaluation pour en tirer une critique constructive de l'épreuve et du barème.`;
  
  const resultsSummary = assignments.filter(a => a.result).map(a => ({
    grade: a.result?.totalGrade,
    criteria: a.result?.criteriaScores.map(c => ({
      name: c.criterionName,
      pts: c.awardedPoints
    }))
  }));

  const prompt = `SUJET ORIGINAL (si disponible):
${subject || "Non fourni"}

BARÈME UTILISÉ:
${JSON.stringify({ title: rubric.title, total: rubric.totalPoints, criteria: rubric.criteria.map(c => ({id: c.id, name: c.name, max: c.maxPoints})) }, null, 2)}

RÉSULTATS DES ÉLÈVES (Résumé, max 50 premiers pour économiser des tokens):
${JSON.stringify(resultsSummary.slice(0, 50), null, 2)}

OBJECTIF:
Générer un "Bilan Global" avec la structure suivante :
- summary: Bilan général synthétique des résultats.
- anomalies: 3 à 5 points concis (15-20 mots max) soulignant ce qui a le plus posé problème (ex: un critère noté trop bas par la majorité).
- recommendations: 3 à 5 conseils de réajustement concrets et brefs (15-20 mots max).
- suggestedRubric : SI ET SEULEMENT SI le barème original te parait très déséquilibré au vu des résultats (ex: questions inadaptées), propose une V2 du barème (en conservant les pondérations ou en adaptant). Les id originaux des critères doivent être conservés si possible. Assure-toi que les maxPoints soient des entiers.`;

  const parsed = await executeLLMRequest(sysInstruction, prompt, schema, []);
  
  if (parsed.suggestedRubric && parsed.suggestedRubric.criteria) {
    parsed.suggestedRubric.criteria = parsed.suggestedRubric.criteria.map((c: any) => ({
      ...c,
      id: c.id || generateId()
    }));
  }

  return parsed as GlobalInsights;
}

export async function analyzeDetailedAuthenticity(
  assignment: Assignment,
  rubric: Rubric,
  abortSignal?: AbortSignal
): Promise<AIAuthenticityReport> {
  const schema = {
    type: Type.OBJECT,
    properties: {
      probability: { type: Type.INTEGER, description: "Probabilité globale recalculée (0-100) que la copie soit écrite par une IA." },
      analysis: { type: Type.STRING, description: "Analyse stylistique et structurelle détaillée (environ 150-240 mots) en français, expliquant les choix syntaxiques, le niveau de vocabulaire, la cohérence, l'usage des connecteurs logiques, et les indices éventuels de génération de texte." },
      confidence: { type: Type.STRING, enum: ["high", "medium", "low"], description: "Indice de confiance dans cette analyse approfondie." },
      stylisticMarkers: {
        type: Type.ARRAY,
        items: { type: Type.STRING },
        description: "Liste de 2 à 4 expressions stylométriques ou caractéristiques d'IA/Humaines repérées (ex: 'Vocabulaire académique suspect', 'Structures syntaxiques lisses et répétitives', 'Expression authentiquement hétérogène')"
      },
      phrasesAnalyzed: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            text: { type: Type.STRING, description: "Extrait de texte ou phrase clé analysée dans la copie." },
            assessment: { type: Type.STRING, description: "Évaluation stylométrique ciblée de cet extrait." },
            probability: { type: Type.INTEGER, description: "Score de suspicion d'intelligence artificielle pour cette section de texte (0-100)." }
          },
          required: ["text", "assessment", "probability"]
        },
        description: "Échantillon de 2 à 4 phrases charnières extraites de la copie illustrant l'analyse."
      }
    },
    required: ["probability", "analysis", "confidence", "stylisticMarkers", "phrasesAnalyzed"]
  };

  const sysInstruction = `Tu es un expert mondial de renom en stylométrie forensique et en déduction de l'origine humaine ou artificielle de documents écrits. Ton ton est neutre, scientifique et d'une clarté pédagogique irréprochable. Tu analyses de manière impartiale si le document d'un élève a été généré manuellement ou à l'aide d'une IA (LLM).`;

  const prompt = `Voici la copie de l'élève à analyser en détail :
${assignment.content}

CONTEXTE DE L'ÉVALUATION (RÉFÉRENCE) :
${JSON.stringify({ title: rubric.title, classLevel: rubric.classLevel || "Non renseigné", totalPoints: rubric.totalPoints }, null, 2)}

En tant qu'expert en stylométrie forensique :
1. Examine la richesse linguistique (les répétitions, la variété lexicale), la structure syntaxique (longueur des phrases, monotonie de retransmission) et la logique des transitions logiques (les tics d'écriture d'IA comme 'en effet', 'de plus', 'ainsi', 'il convient de souligner', 'il est intéressant de constater', etc.).
2. Si le texte de l'élève est extrêmement court, laconique, répond par de simples notations de calcul ou des tirets, ou s'il s'agit d'un questionnaire, sois juste : signale dans ton analyse qu'il n'y a pas assez d'éléments textuels denses pour tirer une conclusion définitive d'IA, et retourne une probabilité basse/neutre (ex: 0 à 10%).
3. Justifie ta décision avec bienveillance et neutralité scientifique. Ne fais jamais de procès d'intention calomnieux. Ta démonstration doit être factuelle.`;

  const result = await executeLLMRequest(sysInstruction, prompt, schema, [], abortSignal);
  
  return {
    ...result,
    analyzedAt: new Date().toISOString(),
    isDetailedAnalysis: true
  } as AIAuthenticityReport;
}

