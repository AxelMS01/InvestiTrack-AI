import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../lib/config', () => ({ config: { demo: false, apiUrl: '/api/v1' } }));
vi.mock('./http-client', () => ({
  request: vi.fn(),
  ApiError: class ApiError extends Error { constructor(public status: number, message: string) { super(message); } },
}));
import { request } from './http-client';
import { assistantApi } from './assistant.api';

const mockRequest = vi.mocked(request);

describe('asistente de producción', () => {
  beforeEach(() => mockRequest.mockReset());

  it('crea una conversación y envía la pregunta y su ámbito al servicio autenticado', async () => {
    mockRequest.mockResolvedValueOnce({ items: [] }).mockResolvedValueOnce({ id: 'conversation-1' })
      .mockResolvedValueOnce({ id: 'answer-1', question: 'Pregunta sintética', text: 'Respuesta' });
    const answer = await assistantApi.ask({ prompt: 'Pregunta sintética', projectId: 'project-1' });
    expect(answer.id).toBe('answer-1');
    expect(mockRequest.mock.calls[2]?.[0]).toBe('/ai/conversations/conversation-1/questions');
    expect(JSON.parse(String(mockRequest.mock.calls[2]?.[2]?.body))).toEqual({
      question: 'Pregunta sintética', projectId: 'project-1', proposalId: null,
    });
  });

  it('reconstruye respuestas y fuentes desde el historial autorizado del servidor', async () => {
    mockRequest.mockResolvedValueOnce({ items: [{ id: 'conversation-1' }] }).mockResolvedValueOnce({ items: [
      { id: 'q', role: 'user', content: 'Pregunta', createdAt: '2026-01-01T00:00:00Z' },
      { id: 'a', role: 'assistant', content: 'Respuesta', createdAt: '2026-01-01T00:00:01Z', sources: [
        { id: 's', documentId: 'd', title: 'Sintético', excerpt: 'Texto', version: 1 },
      ] },
    ] });
    const answers = await assistantApi.history();
    expect(answers[0]).toMatchObject({ id: 'a', question: 'Pregunta', sources: [{ documentId: 'd' }] });
  });

  it('consulta únicamente los mensajes de la conversación seleccionada', async () => {
    mockRequest.mockResolvedValueOnce({ items: [{ id: 'a' }, { id: 'b' }] })
      .mockResolvedValueOnce({ items: [] });
    await assistantApi.history('b');
    expect(mockRequest).toHaveBeenCalledTimes(2);
    expect(mockRequest.mock.calls[1]?.[0]).toBe('/ai/conversations/b/messages');
  });
});
