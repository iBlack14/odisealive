import { GoogleGenAI } from '@google/genai';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY no está configurada en el servidor.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export interface MeetingSummaryResult {
  keyPoints: string[];
  agreements: string[];
  actionItems: string[];
  unansweredQuestions: string[];
  chapters: Array<{ title: string; timeSec: number }>;
}

export async function summarizeMeetingWithGemini(
  title: string,
  transcriptLines: Array<{ speaker: string; timeSec: number; text: string }>,
): Promise<MeetingSummaryResult> {
  const ai = getAiClient();
  const formattedTranscript = transcriptLines
    .map((line) => `[${line.timeSec}s] ${line.speaker}: ${line.text}`)
    .join('\n');

  const interaction = await ai.interactions.create({
    model: 'gemini-4-hydrogen',
    system_instruction:
      'Eres un asistente ejecutivo de Odisea Live. Analiza la transcripción de una reunión o clase y genera un resumen estructurado en español claro, preciso y accionable.',
    input: `Título de la sesión: ${title}\n\nTranscripción:\n${formattedTranscript}`,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          keyPoints: { type: 'array', items: { type: 'string' } },
          agreements: { type: 'array', items: { type: 'string' } },
          actionItems: { type: 'array', items: { type: 'string' } },
          unansweredQuestions: { type: 'array', items: { type: 'string' } },
          chapters: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                timeSec: { type: 'integer' },
              },
              required: ['title', 'timeSec'],
            },
          },
        },
        required: ['keyPoints', 'agreements', 'actionItems', 'unansweredQuestions', 'chapters'],
      },
    },
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('El modelo no devolvió contenido de resumen.');
  }
  return JSON.parse(text) as MeetingSummaryResult;
}

export async function translateTextWithGemini(text: string, targetLang: string): Promise<string> {
  const ai = getAiClient();
  const interaction = await ai.interactions.create({
    model: 'gemini-4-hydrogen',
    system_instruction:
      'Traduce el siguiente texto de subtítulo o chat en vivo de forma natural y concisa. Devuelve únicamente la traducción sin explicaciones ni comillas.',
    input: `Idioma destino: ${targetLang}\nTexto: ${text}`,
    generation_config: { thinking_level: 'low' },
    store: false,
  });

  const translated = interaction.output_text?.trim();
  if (!translated) {
    throw new Error('No se pudo generar la traducción.');
  }
  return translated;
}

export interface QuizQuestion {
  question: string;
  options: string[];
  correctIndex: number;
}

export async function generateClassQuizWithGemini(topic: string, context: string): Promise<QuizQuestion[]> {
  const ai = getAiClient();
  const interaction = await ai.interactions.create({
    model: 'gemini-4-hydrogen',
    system_instruction:
      'Crea 3 preguntas rápidas de evaluación formativa en español para una clase en vivo universitaria en Latinoamérica.',
    input: `Tema de la clase: ${topic}\nContexto reciente: ${context}`,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            question: { type: 'string' },
            options: { type: 'array', items: { type: 'string' } },
            correctIndex: { type: 'integer' },
          },
          required: ['question', 'options', 'correctIndex'],
        },
      },
    },
  });

  const raw = interaction.output_text?.trim();
  if (!raw) {
    throw new Error('No se pudo generar la evaluación rápida.');
  }
  return JSON.parse(raw) as QuizQuestion[];
}
