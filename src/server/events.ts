import type { Response } from 'express';

interface SseClient {
  userId: number;
  role: 'student' | 'staff' | 'admin';
  res: Response;
}

const clients = new Set<SseClient>();

export function registerSseClient(userId: number, role: 'student' | 'staff' | 'admin', res: Response): () => void {
  const client: SseClient = { userId, role, res };
  clients.add(client);
  return () => {
    clients.delete(client);
  };
}

export function broadcastToUsers(userIds: number[], eventName: string, payload: unknown): void {
  const targets = new Set(userIds);
  const message = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const client of clients) {
    if (targets.has(client.userId)) {
      try {
        client.res.write(message);
      } catch {
        clients.delete(client);
      }
    }
  }
}

export function broadcastToAdmins(eventName: string, payload: unknown): void {
  const message = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const client of clients) {
    if (client.role === 'admin') {
      try {
        client.res.write(message);
      } catch {
        clients.delete(client);
      }
    }
  }
}
