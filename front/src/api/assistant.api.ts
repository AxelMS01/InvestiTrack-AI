import { config } from '../lib/config';
import type { AssistantAnswer, ChatInput } from '../features/ai-assistant/model';
import { demoAssistant } from '../demo/assistant';
import { ApiError } from './http-client';
import { request } from './http-client';
import { z } from 'zod';
import { sessionGeneration } from './oidc';

interface AssistantTransport {
  ask: (values: ChatInput) => Promise<AssistantAnswer>;
  history: (conversationId?: string) => Promise<AssistantAnswer[]>;
  answer: (id: string) => Promise<AssistantAnswer>;
  createConversation: () => Promise<string>;
  conversations: () => Promise<{ id: string; title: string }[]>;
  selectConversation: (id: string) => void;
}

const sourceSchema = z.object({
  id: z.string(), documentId: z.string(), title: z.string(), excerpt: z.string(), version: z.number(),
  page: z.number().nullable().optional(), section: z.string().nullable().optional(),
});
const conversationsSchema = z.object({ items: z.array(z.object({ id: z.string(), title: z.string().optional() })) });
const conversationSchema = z.object({ id: z.string() });
const messagesSchema = z.object({ items: z.array(z.object({
  id: z.string(), role: z.string(), content: z.string(), createdAt: z.string(),
  sources: z.array(sourceSchema).optional(),
})) });
const answerSchema = z.object({
  id: z.string(), question: z.string(), text: z.string(), createdAt: z.string(),
  sources: z.array(sourceSchema), denied: z.boolean(), projectIds: z.array(z.string()),
  proposalIds: z.array(z.string()),
});
let activeConversation: { generation: number; id: string } | undefined;
function activeId() {
  return activeConversation?.generation === sessionGeneration() ? activeConversation.id : undefined;
}

async function history(conversationId?: string): Promise<AssistantAnswer[]> {
  const conversations = await request('/ai/conversations', conversationsSchema);
  const selected = conversationId ? conversations.items.filter((item) => item.id === conversationId) : conversations.items;
  const groups = await Promise.all(selected.map(async ({ id }) => {
    const messages = await request(`/ai/conversations/${encodeURIComponent(id)}/messages`, messagesSchema);
    let question = '';
    const answers: AssistantAnswer[] = [];
    for (const message of messages.items) {
      if (message.role === 'user') question = message.content;
      if (message.role === 'assistant') answers.push({
        id: message.id, conversationId: id, question, text: message.content, createdAt: message.createdAt,
        sources: message.sources ?? [], denied: false, projectIds: [], proposalIds: [],
      });
    }
    return answers;
  }));
  return groups.flat().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

const realAssistant: AssistantTransport = {
  async ask(values) {
    const conversations = await request('/ai/conversations', conversationsSchema);
    const conversation = conversations.items.find((item) => item.id === activeId()) ?? conversations.items[0] ?? await request('/ai/conversations', conversationSchema, {
      method: 'POST', body: JSON.stringify({ title: 'Asistente de investigación' }),
    });
    activeConversation = { generation: sessionGeneration(), id: conversation.id };
    return request(`/ai/conversations/${encodeURIComponent(conversation.id)}/questions`, answerSchema, {
      method: 'POST', body: JSON.stringify({
        question: values.prompt, projectId: values.projectId || null, proposalId: values.proposalId || null,
      }),
    });
  },
  history,
  async createConversation() {
    const generation = sessionGeneration();
    const created = await request('/ai/conversations', conversationSchema, {
      method: 'POST', body: JSON.stringify({ title: 'Nueva conversación' }),
    });
    if (generation !== sessionGeneration()) throw new ApiError(401, 'La sesión cambió.');
    activeConversation = { generation, id: created.id };
    return created.id;
  },
  async conversations() {
    const result = await request('/ai/conversations', conversationsSchema);
    return result.items.map((item) => ({ id: item.id, title: item.title ?? 'Conversación' }));
  },
  selectConversation(id) { activeConversation = { generation: sessionGeneration(), id }; },
  async answer(id) {
    const result = (await history()).find((item) => item.id === id);
    if (!result) throw new ApiError(404, 'La respuesta no está disponible para tu cuenta.');
    return result;
  },
};

export const assistantApi: AssistantTransport = config.demo
  ? {
      ask: demoAssistant.ask,
      history: async () => demoAssistant.history(),
      answer: async (id) => demoAssistant.answer(id),
      createConversation: async () => '',
      conversations: async () => [],
      selectConversation: () => {},
    }
  : realAssistant;
