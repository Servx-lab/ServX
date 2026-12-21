import { RecursiveCharacterTextSplitter } from '@langchain/textsplitters';
import OpenAI from 'openai';

export const chunkMarkdown = async (
    text: string,
    options: { chunkSize: number; chunkOverlap: number }
): Promise<string[]> =>
    RecursiveCharacterTextSplitter.fromLanguage('markdown', options).splitText(text);

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Embeds `text`, retrying HTTP 429 with exponential backoff (delay doubles each attempt). */
export const generateEmbeddingWithRetry = async (
    text: string,
    { initialDelayMs = 1000, maxRetries = 5 }: { initialDelayMs?: number; maxRetries?: number } = {}
): Promise<number[]> => {
    const openai = new OpenAI();
    for (let attempt = 0; ; attempt++) {
        try {
            const res = await openai.embeddings.create({ model: 'text-embedding-3-small', input: text });
            return res.data[0].embedding;
        } catch (err: any) {
            if (err?.status !== 429 || attempt >= maxRetries) throw err;
            await sleep(initialDelayMs * 2 ** attempt);
        }
    }
};
