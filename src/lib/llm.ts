import { GoogleGenAI, Type } from '@google/genai';
import { ReferenceFile } from '../types';

export function repairJsonString(str: string): string {
    // 1. Find the first '{' or '[' to start the JSON payload
    const startObj = str.indexOf('{');
    const startArr = str.indexOf('[');
    let start = -1;
    if (startObj !== -1 && startArr !== -1) {
        start = Math.min(startObj, startArr);
    } else if (startObj !== -1) {
        start = startObj;
    } else if (startArr !== -1) {
        start = startArr;
    }
    
    if (start === -1) {
        return str; // No JSON structure found, return as-is
    }
    
    const jsonCandidate = str.substring(start);
    
    let cleanText = "";
    let inString = false;
    let bracketStack: ('{' | '[' | '"')[] = [];
    let hasStarted = false;
    
    const findNextNonWhitespaceChar = (s: string, startIndex: number): string => {
        for (let idx = startIndex; idx < s.length; idx++) {
            const c = s[idx];
            if (c !== ' ' && c !== '\t' && c !== '\n' && c !== '\r') {
                return c;
            }
        }
        return '';
    };
    
    let i = 0;
    while (i < jsonCandidate.length) {
        const char = jsonCandidate[i];
        
        // Handle escapes inside strings
        if (inString && char === '\\') {
            cleanText += '\\';
            if (i + 1 < jsonCandidate.length) {
                cleanText += jsonCandidate[i + 1];
                i += 2;
            } else {
                i += 1;
            }
            continue;
        }
        
        // Handle strings
        if (char === '"') {
            if (!inString) {
                inString = true;
                cleanText += '"';
                bracketStack.push('"');
                hasStarted = true;
                i++;
            } else {
                // Determine if this is a valid end quote
                const nextChar = findNextNonWhitespaceChar(jsonCandidate, i + 1);
                const isValidEnd = nextChar === ':' || nextChar === ',' || nextChar === '}' || nextChar === ']' || nextChar === '';
                
                if (isValidEnd) {
                    inString = false;
                    cleanText += '"';
                    if (bracketStack[bracketStack.length - 1] === '"') {
                        bracketStack.pop();
                    }
                    i++;
                } else {
                    // Escape unescaped double quote
                    cleanText += '\\"';
                    i++;
                }
            }
            
            // If the stack is empty after processing the quote, stop
            if (hasStarted && !inString && bracketStack.length === 0) {
                break;
            }
            continue;
        }
        
        if (inString) {
            if (char === '\n') {
                cleanText += '\\n';
            } else if (char === '\r') {
                cleanText += '\\r';
            } else if (char === '\t') {
                cleanText += ' '; // Convert physical tabs to spaces inside strings to prevent formatting bloat/syntax errors
            } else {
                cleanText += char;
            }
            i++;
        } else {
            // Structural tracking
            if (char === '{' || char === '[') {
                bracketStack.push(char);
                cleanText += char;
                hasStarted = true;
                i++;
            } else if (char === '}') {
                if (bracketStack[bracketStack.length - 1] === '{') {
                    bracketStack.pop();
                }
                cleanText += char;
                i++;
            } else if (char === ']') {
                if (bracketStack[bracketStack.length - 1] === '[') {
                    bracketStack.pop();
                }
                cleanText += char;
                i++;
            } else {
                cleanText += char;
                i++;
            }
            
            // If the stack is empty after processing structural character, stop
            if (hasStarted && bracketStack.length === 0) {
                break;
            }
        }
    }
    
    // Close unclosed string
    if (inString) {
        cleanText += '"';
        if (bracketStack[bracketStack.length - 1] === '"') {
            bracketStack.pop();
        }
    }
    
    // Remove trailing comma if present before closing JSON structure
    cleanText = cleanText.trimEnd();
    cleanText = cleanText.replace(/,\s*$/, '');
    
    // Close structural brackets
    while (bracketStack.length > 0) {
        const last = bracketStack.pop();
        if (last === '{') {
            cleanText += '}';
        } else if (last === '[') {
            cleanText += ']';
        }
    }
    
    return cleanText;
}

function extractJson(content: string): string {
    return repairJsonString(content);
}

import { convertPdfToBase64Images, extractTextFromPdf } from './pdfUtils';

export interface LLMLog {
  id: string;
  timestamp: string;
  provider: string;
  model: string;
  systemInstruction: string;
  userPrompt: string;
  schema: any;
  filesCount: number;
  filesNames: string[];
  options: {
    premiumDiffing: boolean;
    extractHighlights: boolean;
  };
  status: 'pending' | 'success' | 'error';
  duration?: number;
  response?: any;
  error?: string;
}

export let llmLogs: LLMLog[] = [];
const listeners = new Set<() => void>();

export function subscribeToLogs(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function clearLogs() {
  llmLogs = [];
  notifyListeners();
}

function notifyListeners() {
  listeners.forEach((l) => {
    try {
      l();
    } catch (e) {}
  });
}

export async function executeLLMRequest(
  systemInstruction: string,
  userPrompt: string,
  schema: any,
  files: ReferenceFile[] = [],
  abortSignal?: AbortSignal,
  providerOverride?: string,
  modelOverride?: string
): Promise<any> {
    const provider = providerOverride || localStorage.getItem('edugrade_ai_provider') || 'gemini';
    const model = modelOverride || localStorage.getItem('edugrade_ai_model') || 'gemini-3.5-flash';
    const keysStr = localStorage.getItem('edugrade_api_keys');
    let keys = { gemini: process.env.GEMINI_API_KEY, mistral: '', openrouter: '' };
    if (keysStr) { 
        try { 
            const parsed = JSON.parse(keysStr);
            keys.mistral = parsed.mistral || '';
            keys.openrouter = parsed.openrouter || '';
            keys.gemini = parsed.gemini || process.env.GEMINI_API_KEY;
        } catch(e){} 
    }

    const startTime = Date.now();
    const logItem: LLMLog = {
      id: Math.random().toString(36).substring(2, 9),
      timestamp: new Date().toISOString(),
      provider,
      model,
      systemInstruction,
      userPrompt,
      schema,
      filesCount: files.length,
      filesNames: files.map(f => f.name),
      options: {
        premiumDiffing: localStorage.getItem('edugrade_premium_diffing') === 'true',
        extractHighlights: localStorage.getItem('edugrade_extract_highlights') !== 'false'
      },
      status: 'pending'
    };

    llmLogs = [logItem, ...llmLogs].slice(0, 50);
    notifyListeners();

    try {
        const result = await executeLLMRequestInternal(provider, model, keys, systemInstruction, userPrompt, schema, files, abortSignal);
        logItem.status = 'success';
        logItem.duration = Date.now() - startTime;
        logItem.response = result;
        notifyListeners();
        if (result && typeof result === 'object') {
            result._durationMs = logItem.duration;
        }
        return result;
    } catch (error: any) {
        logItem.status = 'error';
        logItem.duration = Date.now() - startTime;
        logItem.error = error?.message || String(error);
        notifyListeners();
        throw error;
    }
}

async function executeLLMRequestInternal(
  provider: string,
  model: string,
  keys: any,
  systemInstruction: string,
  userPrompt: string,
  schema: any,
  files: ReferenceFile[] = [],
  abortSignal?: AbortSignal
): Promise<any> {
    const combinedPrompt = `${systemInstruction}\n\n${userPrompt}`;

    const executeWithTimeout = <T>(promise: Promise<T>, timeoutMs: number): Promise<T> => {
        return Promise.race([
            promise,
            new Promise<T>((_, reject) => {
                const timer = setTimeout(() => reject(new Error(`Timeout de la requête (${timeoutMs / 1000}s). Veuillez réessayer.`)), timeoutMs);
                if (abortSignal) {
                    abortSignal.addEventListener('abort', () => {
                        clearTimeout(timer);
                        reject(new Error("Request aborted"));
                    });
                    if (abortSignal.aborted) {
                        clearTimeout(timer);
                        reject(new Error("Request aborted"));
                    }
                }
            })
        ]);
    };

    const timeoutLimit = 180000; // 3 minutes timeout

    if (provider === 'gemini') {
        const geminiKey = keys.gemini || process.env.GEMINI_API_KEY;
        if (!geminiKey) {
            throw new Error("Clé API absente : Une clé API Gemini est nécessaire pour utiliser l'IA dans l'application. Veuillez configurer votre clé dans les paramètres (icône ⚙️ en haut à droite).");
        }
        const ai = new GoogleGenAI({
            apiKey: geminiKey,
            httpOptions: {
                headers: {
                    'User-Agent': 'aistudio-build',
                }
            }
        });
        const parts: any[] = [];
        for (const file of files) {
            parts.push({
                inlineData: {
                    mimeType: file.mimeType,
                    data: file.data
                }
            });
        }
        parts.push({ text: combinedPrompt });

        const requestPromise = ai.models.generateContent({
            model: model,
            contents: { parts: parts },
            config: {
              responseMimeType: "application/json",
              responseSchema: schema
            }
        });

        const response = await executeWithTimeout(requestPromise, timeoutLimit);

        if (!response.text) throw new Error("Empty AI response");
        try {
            const parsed = JSON.parse(repairJsonString(response.text));
            if (parsed && typeof parsed === 'object') {
                if (response.usageMetadata) {
                    parsed._promptTokens = response.usageMetadata.promptTokenCount;
                    parsed._completionTokens = response.usageMetadata.candidatesTokenCount;
                    parsed._totalTokens = response.usageMetadata.totalTokenCount;
                }
            }
            return parsed;
        } catch (e) {
            console.error("Failed to parse Gemini JSON:", response.text);
            throw new Error(`Invalid JSON returned from Gemini: ${e}`);
        }
    }

    if (provider === 'mistral' || provider === 'openrouter') {
        const apiKey = provider === 'mistral' ? keys.mistral : keys.openrouter;
        if (!apiKey) {
            throw new Error(`Clé API absente : Une clé API ${provider === 'mistral' ? 'Mistral' : 'OpenRouter'} est nécessaire pour utiliser ce modèle. Veuillez la configurer dans les paramètres (icône ⚙️ en haut à droite).`);
        }
        
        const endpoint = provider === 'mistral' 
            ? 'https://api.mistral.ai/v1/chat/completions'
            : 'https://openrouter.ai/api/v1/chat/completions';

        // Prepare content array similar to OpenAI Vision
        const contentArray: any[] = [
            { type: "text", text: `${combinedPrompt}\n\nIMPORTANT: OUTPUT EXCLUSIVELY RAW JSON CONFORMING TO THE FOLLOWING JSON SCHEMA:\n${JSON.stringify(schema, null, 2)}\n\nDO NOT OUTPUT MARKDOWN BLOCKS OR OTHER SURROUNDING TEXT. JUST RAW JSON.` }
        ];

        for (const file of files) {
            if (file.mimeType === 'application/pdf') {
                try {
                    // Convert PDF to images for universal multimodal support (Pixtral, Claude via Openrouter, etc.)
                    const base64Images = await convertPdfToBase64Images(file.data);
                    for (const imgBase64 of base64Images) {
                        contentArray.push({
                            type: "image_url",
                            image_url: { url: `data:image/jpeg;base64,${imgBase64}` }
                        });
                    }
                } catch (e) {
                    console.error("Failed to convert PDF to images, falling back to text extraction:", e);
                    let fallbackText = "";
                    try {
                        fallbackText = await extractTextFromPdf(file.data);
                    } catch (textErr) {
                        console.error("Failed text extraction fallback:", textErr);
                        fallbackText = "[Le PDF n'a pas pu être converti en images ni en texte]";
                    }
                    contentArray.push({
                        type: "text",
                        text: `--- Contenu extrait du document PDF (${file.name || 'document'}) ---\n${fallbackText}\n--- Fin du document ---`
                    });
                }
            } else if (file.mimeType.startsWith('image/')) {
                contentArray.push({
                    type: "image_url",
                    image_url: { url: `data:${file.mimeType};base64,${file.data}` }
                });
            } else {
                // Handle non-image, non-pdf files (e.g., text/html, text/plain) as text
                let decodedText = "";
                try {
                    const binStr = atob(file.data);
                    const bytes = new Uint8Array(binStr.length);
                    for (let i = 0; i < binStr.length; i++) {
                        bytes[i] = binStr.charCodeAt(i);
                    }
                    decodedText = new TextDecoder().decode(bytes);
                    if (file.mimeType === "text/html") {
                        decodedText = decodedText.replace(/src=["']data:image\/[^"';]+;base64,[^"']+["']/gi, 'src="" alt="[Image]"');
                    }
                } catch (e) {
                    decodedText = "[Erreur: Fichier incompatible ou illisible]";
                }
                contentArray.push({
                    type: "text",
                    text: `--- Contenu du document joint (${file.name || 'document'}) ---\n${decodedText}\n--- Fin du document ---`
                });
            }
        }

        const hasImages = contentArray.some(c => c.type === 'image_url');
        const finalContent = hasImages ? contentArray : contentArray.map(c => c.text).join('\n\n');

        const body = {
            model: model,
            messages: [
                { role: "user", content: finalContent }
            ],
            response_format: { type: "json_object" } // Works on mistral & openrouter depending on model, but instructions reinforce it
        };

        const headers: Record<string, string> = {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${apiKey}`
        };

        if (provider === 'openrouter') {
            headers['HTTP-Referer'] = 'https://ai.studio/build';
            headers['X-Title'] = 'EduGrade';
        }

        const requestPromise = fetch(endpoint, {
            method: 'POST',
            headers: headers,
            body: JSON.stringify(body),
            signal: abortSignal
        });

        const res = await executeWithTimeout(requestPromise, timeoutLimit);

        if (!res.ok) {
            const errBody = await res.text();
            throw new Error(`API Error ${provider}: ${res.status} - ${errBody}`);
        }

        const data = await res.json();
        const textContent = data.choices[0].message.content;
        
        try {
            const parsed = JSON.parse(extractJson(textContent));
            if (parsed && typeof parsed === 'object') {
                if (data.usage) {
                    parsed._promptTokens = data.usage.prompt_tokens;
                    parsed._completionTokens = data.usage.completion_tokens;
                    parsed._totalTokens = data.usage.total_tokens;
                }
            }
            return parsed;
        } catch(e) {
            console.error("Failed to parse JSON:", textContent);
            throw new Error(`Invalid JSON returned from ${provider}: ${e}`);
        }
    }

    throw new Error(`Unknown AI provider: ${provider}`);
}
