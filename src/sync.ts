import type { SyncMessage } from './types';

/** Callbacks invoked by SyncClient on connection events. */
export interface SyncClientCallbacks {
  /** Called when a sync message is received from the server. */
  onMessage: (msg: SyncMessage) => void;
  /** Called when the WebSocket connection is established (or re-established). */
  onConnect: () => void;
  /** Called when the WebSocket connection is lost. */
  onDisconnect: () => void;
}

const MAX_RETRIES = 10;
const INITIAL_RETRY_DELAY_MS = 1000;
const MAX_RETRY_DELAY_MS = 10000;
const HEARTBEAT_INTERVAL_MS = 30000;

/**
 * WebSocket client with auto-reconnect, message queueing, and room management.
 *
 * Handles cross-device real-time synchronization with the duo-todo server.
 * Features:
 * - Automatic connection on construction
 * - Exponential backoff reconnection (1s → 2s → 4s → 8s → 10s cap, max 10 retries)
 * - Message queue during disconnection, auto-flushed on reconnect
 * - Room management with automatic re-join on reconnect
 * - 30-second heartbeat for connection health monitoring
 */
export class SyncClient {
  private ws: WebSocket | null = null;
  private url: string;
  private callbacks: SyncClientCallbacks;
  private messageQueue: SyncMessage[] = [];
  private joinedRooms: Set<string> = new Set();
  private retryCount = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private manualDisconnect = false;

  /**
   * Create a SyncClient and immediately initiate connection.
   * @param callbacks - Event callbacks for message, connect, and disconnect.
   */
  constructor(callbacks: SyncClientCallbacks) {
    this.callbacks = callbacks;
    this.url = this.buildUrl();
    this.connect();
  }

  /**
   * Build the WebSocket URL based on the current environment.
   * Priority:
   * 1. ?server=ws://... URL parameter (for split deployment)
   * 2. localStorage 'wsServer' (persisted from previous ?server= param)
   * 3. Dev mode: ws://localhost:3000/ws
   * 4. Production: same origin, upgrading http→ws / https→wss
   */
  private buildUrl(): string {
    // 1. Check URL parameter for explicit WebSocket server
    const params = new URLSearchParams(window.location.search);
    const serverParam = params.get('server');
    if (serverParam) {
      localStorage.setItem('wsServer', serverParam);
      return serverParam;
    }

    // 2. Check localStorage for previously saved server URL
    const savedServer = localStorage.getItem('wsServer');
    if (savedServer) {
      // If current origin is not the same as the WebSocket server origin,
      // use the saved server URL (split deployment mode)
      const isDev = window.location.hostname === 'localhost' && window.location.port === '5173';
      if (!isDev) {
        return savedServer;
      }
    }

    // 3. Dev mode: connect to local WebSocket server
    const isDev = window.location.hostname === 'localhost' && window.location.port === '5173';
    if (isDev) {
      return 'ws://localhost:3000/ws';
    }

    // 4. Production: same origin
    return `${window.location.origin.replace('http', 'ws')}/ws`;
  }

  /**
   * Establish a WebSocket connection. If a previous connection exists,
   * its event handlers are detached before closing.
   */
  connect(): void {
    this.manualDisconnect = false;

    // Detach handlers from any existing WebSocket before replacing
    if (this.ws) {
      this.ws.onopen = null;
      this.ws.onclose = null;
      this.ws.onmessage = null;
      this.ws.onerror = null;
      try {
        this.ws.close();
      } catch {
        // Ignore close errors on already-closed sockets
      }
      this.ws = null;
    }

    try {
      this.ws = new WebSocket(this.url);
    } catch {
      // WebSocket constructor can throw if URL is invalid
      this.handleDisconnect();
      return;
    }

    this.ws.onopen = () => {
      this.retryCount = 0;
      this.startHeartbeat();
      // Notify store first so it can send hello before room joins
      this.callbacks.onConnect();
      this.flushQueue();
      this.rejoinRooms();
    };

    this.ws.onmessage = (event: MessageEvent) => {
      try {
        const msg = JSON.parse(event.data as string) as SyncMessage;
        this.callbacks.onMessage(msg);
      } catch {
        // Ignore malformed messages
      }
    };

    this.ws.onclose = () => {
      this.stopHeartbeat();
      if (!this.manualDisconnect) {
        this.handleDisconnect();
      }
      this.callbacks.onDisconnect();
    };

    this.ws.onerror = () => {
      // Errors are handled via the onclose event that follows
    };
  }

  /**
   * Schedule a reconnection attempt with exponential backoff.
   * Delay sequence: 1s, 2s, 4s, 8s, 10s, 10s, ... (capped at 10s).
   */
  private handleDisconnect(): void {
    if (this.retryCount >= MAX_RETRIES) {
      return;
    }
    const delay = Math.min(
      INITIAL_RETRY_DELAY_MS * Math.pow(2, this.retryCount),
      MAX_RETRY_DELAY_MS,
    );
    this.retryCount++;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      this.connect();
    }, delay);
  }

  /** Flush all queued messages to the server after a successful connection. */
  private flushQueue(): void {
    while (this.messageQueue.length > 0) {
      const msg = this.messageQueue.shift()!;
      this.rawSend(msg);
    }
  }

  /** Re-join all previously joined rooms after reconnection. */
  private rejoinRooms(): void {
    for (const projectId of this.joinedRooms) {
      this.rawSend({ type: 'join-room', projectId });
    }
  }

  /** Send a message directly over the WebSocket without queueing. */
  private rawSend(msg: SyncMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  /**
   * Start the heartbeat timer. Every 30 seconds, checks connection health.
   * If the connection is unexpectedly lost, triggers reconnection.
   */
  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.heartbeatTimer = setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        // Connection is healthy; the server sends protocol-level pings
        // and the browser automatically responds with pongs.
      } else if (!this.manualDisconnect) {
        this.handleDisconnect();
      }
    }, HEARTBEAT_INTERVAL_MS);
  }

  /** Stop the heartbeat timer. */
  private stopHeartbeat(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  /**
   * Send a sync message to the server. If the connection is not open,
   * the message is queued and will be automatically flushed upon
   * reconnection.
   * @param msg - The sync message to send.
   */
  send(msg: SyncMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.rawSend(msg);
    } else {
      this.messageQueue.push(msg);
    }
  }

  /**
   * Join a project room. The room membership is tracked so that it can
   * be automatically re-joined after reconnection.
   * @param projectId - The project ID to join.
   */
  joinRoom(projectId: string): void {
    this.joinedRooms.add(projectId);
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.rawSend({ type: 'join-room', projectId });
    }
  }

  /**
   * Leave a project room.
   * @param projectId - The project ID to leave.
   */
  leaveRoom(projectId: string): void {
    this.joinedRooms.delete(projectId);
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.rawSend({ type: 'leave-room', projectId });
    }
  }

  /**
   * Check whether the WebSocket is currently connected.
   * @returns True if the connection is in the OPEN state.
   */
  isConnected(): boolean {
    return this.ws !== null && this.ws.readyState === WebSocket.OPEN;
  }

  /**
   * Manually disconnect and stop auto-reconnection. Use connect() to
   * resume the connection.
   */
  disconnect(): void {
    this.manualDisconnect = true;
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    this.stopHeartbeat();
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignore close errors
      }
    }
  }
}
