export interface Criterion {
  id: string;
  name: string;
  description: string;
  maxPoints: number;
}

export interface Rubric {
  title: string;
  classLevel?: string;
  totalPoints: number;
  criteria: Criterion[];
  teacherInstructions?: string;
  referenceDocumentType?: 'subject' | 'corrigé' | 'combined';
}

export interface CriterionScore {
  criterionId: string;
  criterionName: string;
  awardedPoints: number;
  comment: string;
  associatedQuotes?: string[]; // Extraits de la copie liés à ce critère
  analyticalVerification?: string; // Analyse intermédiaire pour éliminer les erreurs logiques d'IA
}

export interface PedagogicalFeedback {
  globalScore: string;
  strengths: string[];
  improvements: string[];
  detailedCorrection: string;
}

export interface AIAuthenticityReport {
  probability: number;
  analysis: string; // Analyse stylométrique détaillée et structurelle
  confidence: 'high' | 'medium' | 'low';
  stylisticMarkers: string[]; // ex: "vocabulaire excessivement stérile", "marqueurs de transition artificiels", etc.
  phrasesAnalyzed: Array<{ text: string; assessment: string; probability: number }>;
  analyzedAt: string;
  isDetailedAnalysis?: boolean;
}

export interface GradingResult {
  extractedStudentName?: string;
  totalGrade: number;
  pedagogicalFeedback: PedagogicalFeedback | string;
  teacherNotes: string;
  aiProbability: number;
  aiAuthenticityReport?: AIAuthenticityReport; // Rapport d'analyse d'authenticité approfondie de second niveau
  authenticityError?: string; // Message d'erreur si l'analyse Forensic échoue
  criteriaScores: CriterionScore[];
  confidenceScore?: 'high' | 'medium' | 'low';
  confidenceReason?: string;
  extractedTextHtml?: string; // Transcription complète avec réponses des élèves en couleur (<span class="student-answer">...</span>)
  detectedStudentAnswers?: string[]; // Extraits exacts des réponses de l'élève pour le surlignement d'origine
  isFeedbackOutdated?: boolean;
  gradedAt?: string;
  aiModelUsed?: string;
  usedPremiumDiffing?: boolean;
  usedReviewMode?: boolean;
  tokensPrompt?: number;
  tokensCompletion?: number;
  tokensTotal?: number;
  executionDurationMs?: number;
}

export interface ReferenceFile {
  name: string;
  mimeType: string;
  data: string; // Base64 chunk
}

export interface Assignment {
  id: string;
  studentName: string;
  content: string;
  attachedFile?: ReferenceFile;
  status: 'pending' | 'grading' | 'graded' | 'validated' | 'error' | 'offline_pending';
  result?: GradingResult;
  errorMsg?: string;
}

export interface GlobalInsights {
  summary: string;
  anomalies: string[];
  recommendations: string[];
  suggestedRubric?: Rubric;
}

export interface Session {
  id: string;
  date: string;
  name: string;
  rubric: Rubric | null;
  assignments: Assignment[];
  globalInsights?: GlobalInsights;
  isGlobalInsightsOutdated?: boolean;
  subject?: string;
  rubricFile?: ReferenceFile;
  rubricFileType?: 'subject' | 'corrigé' | 'combined' | 'auto';
  rubricClassLevel?: string;
  rubricChatHistory?: { role: 'user' | 'assistant'; content: string }[];
}
