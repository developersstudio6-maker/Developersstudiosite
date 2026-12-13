import type { Server as HttpServer } from 'http';
import type { Request, Response } from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import type { ExecutiveRoleCode, PermissionKey } from './rbac.ts';

export interface RealtimeClientIdentity {
  userId: string;
  fullName: string;
  roleCode: ExecutiveRoleCode;
  perms: Set<PermissionKey>;
  connectedAt: string;
}

export interface AuthenticatedWsClient extends RealtimeClientIdentity {
  transport: 'ws';
  socket: WebSocket;
  isAlive: boolean;
}

export interface AuthenticatedSseClient extends RealtimeClientIdentity {
  transport: 'sse';
  res: Response;
  heartbeatTimer: NodeJS.Timeout;
}

export type RealtimeClient = AuthenticatedWsClient | AuthenticatedSseClient;

export interface OnlineExecutive {
  userId: string;
  fullName: string;
  roleCode: ExecutiveRoleCode;
  connectedAt: string;
}

export type TokenAuthenticator = (token: string) => {
  userId: string;
  fullName: string;
  roleCode: ExecutiveRoleCode;
  perms: Set<PermissionKey>;
} | null;

const clients = new Set<RealtimeClient>();

function safeSendWs(ws: WebSocket, message: Record<string, unknown>): void {
  if (ws.readyState === WebSocket.OPEN) {
    try {
      ws.send(JSON.stringify(message));
    } catch {
      // ignore closed socket race
    }
  }
}

function safeSendSse(res: Response, message: Record<string, unknown>): void {
  if (!res.writableEnded) {
    try {
      res.write(`data: ${JSON.stringify(message)}\n\n`);
    } catch {
      // ignore closed stream race
    }
  }
}

function sendToClient(client: RealtimeClient, message: Record<string, unknown>): void {
  if (client.transport === 'ws') {
    safeSendWs(client.socket, message);
  } else {
    safeSendSse(client.res, message);
  }
}

export function getOnlineExecutives(): OnlineExecutive[] {
  const dedup = new Map<string, OnlineExecutive>();
  for (const c of clients) {
    if (!dedup.has(c.userId)) {
      dedup.set(c.userId, {
        userId: c.userId,
        fullName: c.fullName,
        roleCode: c.roleCode,
        connectedAt: c.connectedAt,
      });
    }
  }
  return Array.from(dedup.values());
}

function broadcastPresence(): void {
  const online = getOnlineExecutives();
  const msg = {
    type: 'presence:update',
    online,
    timestamp: new Date().toISOString(),
  };
  for (const c of clients) {
    sendToClient(c, msg);
  }
}

export function broadcastAdminEvent(
  eventType: string,
  payload: unknown,
  canReceive?: (client: RealtimeClientIdentity) => boolean
): void {
  const msg = {
    type: eventType,
    payload,
    timestamp: new Date().toISOString(),
  };
  for (const client of clients) {
    if (canReceive && !canReceive(client)) continue;
    sendToClient(client, msg);
  }
}

export function disconnectUserSockets(userId: string): void {
  let changed = false;
  for (const client of Array.from(clients)) {
    if (client.userId === userId) {
      clients.delete(client);
      if (client.transport === 'ws') {
        try {
          client.socket.close(4001, 'Session revoked');
        } catch {
          // ignore
        }
      } else {
        clearInterval(client.heartbeatTimer);
        try {
          safeSendSse(client.res, { type: 'session:revoked' });
          client.res.end();
        } catch {
          // ignore
        }
      }
      changed = true;
    }
  }
  if (changed) broadcastPresence();
}

// Standard HTTP Server-Sent Events (SSE) stream — works 100% through every HTTPS proxy / Cloud Run load balancer
export function registerAdminSseClient(
  req: Request,
  res: Response,
  verified: {
    userId: string;
    fullName: string;
    roleCode: ExecutiveRoleCode;
    perms: Set<PermissionKey>;
  }
): void {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const heartbeatTimer = setInterval(() => {
    if (!res.writableEnded) {
      try {
        res.write(': ping\n\n');
      } catch {
        // ignore
      }
    }
  }, 15_000);

  const client: AuthenticatedSseClient = {
    transport: 'sse',
    res,
    heartbeatTimer,
    userId: verified.userId,
    fullName: verified.fullName,
    roleCode: verified.roleCode,
    perms: verified.perms,
    connectedAt: new Date().toISOString(),
  };
  clients.add(client);

  safeSendSse(res, {
    type: 'auth:ok',
    online: getOnlineExecutives(),
    timestamp: new Date().toISOString(),
  });
  broadcastPresence();

  const cleanup = () => {
    clearInterval(heartbeatTimer);
    if (clients.delete(client)) {
      broadcastPresence();
    }
  };

  req.on('close', cleanup);
  req.on('aborted', cleanup);
  res.on('close', cleanup);
}

// =============================================================================
// PUBLIC WEBSITE REAL-TIME SSE HUB (Stats, Projects, Reviews, Arcade, Team)
// =============================================================================
interface PublicSiteSseClient {
  res: Response;
  heartbeatTimer: NodeJS.Timeout;
}

const publicSiteClients = new Set<PublicSiteSseClient>();
const MAX_PUBLIC_SSE_CLIENTS = 500;

export function broadcastSiteEvent(eventType: string, payload: unknown): void {
  const msg = {
    type: eventType,
    payload,
    timestamp: new Date().toISOString(),
  };
  for (const client of publicSiteClients) {
    safeSendSse(client.res, msg);
  }
}

export function registerPublicSiteSseClient(req: Request, res: Response): void {
  if (publicSiteClients.size >= MAX_PUBLIC_SSE_CLIENTS) {
    res.status(503).json({ error: 'Live stream busy. Please retry shortly.' });
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const heartbeatTimer = setInterval(() => {
    if (!res.writableEnded) {
      try {
        res.write(': ping\n\n');
      } catch {
        // ignore
      }
    }
  }, 20_000);

  const client: PublicSiteSseClient = { res, heartbeatTimer };
  publicSiteClients.add(client);

  safeSendSse(res, {
    type: 'site:connected',
    timestamp: new Date().toISOString(),
  });

  const cleanup = () => {
    clearInterval(heartbeatTimer);
    publicSiteClients.delete(client);
  };

  req.on('close', cleanup);
  req.on('aborted', cleanup);
  res.on('close', cleanup);
}

export function attachAdminRealtimeServer(
  httpServer: HttpServer,
  authenticateToken: TokenAuthenticator
): WebSocketServer {
  const wss = new WebSocketServer({ server: httpServer, path: '/ws/admin' });

  const heartbeat = setInterval(() => {
    for (const client of Array.from(clients)) {
      if (client.transport !== 'ws') continue;
      if (!client.isAlive) {
        clients.delete(client);
        try {
          client.socket.terminate();
        } catch {
          // ignore
        }
        broadcastPresence();
        continue;
      }
      client.isAlive = false;
      try {
        client.socket.ping();
      } catch {
        // ignore
      }
    }
  }, 25_000);

  wss.on('close', () => clearInterval(heartbeat));

  wss.on('connection', (ws) => {
    let authedClient: AuthenticatedWsClient | null = null;

    const authTimer = setTimeout(() => {
      if (!authedClient) {
        safeSendWs(ws, { type: 'auth:error', error: 'Authentication timeout.' });
        ws.close(4003, 'Auth timeout');
      }
    }, 6000);

    ws.on('pong', () => {
      if (authedClient) authedClient.isAlive = true;
    });

    ws.on('message', (raw) => {
      let msg: { type?: string; token?: string } | null = null;
      try {
        msg = JSON.parse(raw.toString('utf8')) as { type?: string; token?: string };
      } catch {
        return;
      }
      if (!msg || typeof msg.type !== 'string') return;

      if (msg.type === 'ping') {
        safeSendWs(ws, { type: 'pong', timestamp: new Date().toISOString() });
        return;
      }

      if (msg.type === 'auth') {
        clearTimeout(authTimer);
        const token = typeof msg.token === 'string' ? msg.token.trim() : '';
        const verified = token ? authenticateToken(token) : null;
        if (!verified) {
          safeSendWs(ws, { type: 'auth:error', error: 'Invalid or expired session token.' });
          ws.close(4001, 'Unauthorized');
          return;
        }

        if (authedClient) {
          clients.delete(authedClient);
        }
        authedClient = {
          transport: 'ws',
          socket: ws,
          userId: verified.userId,
          fullName: verified.fullName,
          roleCode: verified.roleCode,
          perms: verified.perms,
          connectedAt: new Date().toISOString(),
          isAlive: true,
        };
        clients.add(authedClient);

        safeSendWs(ws, {
          type: 'auth:ok',
          online: getOnlineExecutives(),
          timestamp: new Date().toISOString(),
        });
        broadcastPresence();
      }
    });

    ws.on('close', () => {
      clearTimeout(authTimer);
      if (authedClient) {
        clients.delete(authedClient);
        authedClient = null;
        broadcastPresence();
      }
    });

    ws.on('error', () => {
      clearTimeout(authTimer);
      if (authedClient) {
        clients.delete(authedClient);
        authedClient = null;
        broadcastPresence();
      }
    });
  });

  return wss;
}
