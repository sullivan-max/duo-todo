import { useSyncExternalStore } from 'react';
import type {
  Project,
  User,
  Todo,
  SyncMessage,
  Priority,
  TodoStatus,
} from './types';
import { SyncClient } from './sync';

const STORAGE_KEY = 'duo-todo-projects';
const USER_KEY = 'duo-todo-user';
const CHANNEL_NAME = 'duo-todo-sync'; // Used for BroadcastChannel fallback
const PRESENCE_TIMEOUT_MS = 8000;
const HEARTBEAT_INTERVAL_MS = 3000;
const PRESENCE_CHECK_INTERVAL_MS = 2000;

type Listener = () => void;
type PatCallback = (fromUser: User) => void;

interface ToastState {
  message: string;
  type: 'info' | 'error' | 'success';
  id: number;
}

interface PresenceInfo {
  user: User;
  lastSeen: number;
  projectId: string;
}

/**
 * Singleton store managing all application state:
 * - Project / todo CRUD with localStorage persistence
 * - Cross-device synchronization via WebSocket (SyncClient)
 * - BroadcastChannel fallback when WebSocket is unavailable
 * - Real-time presence detection via heartbeat messages
 * - "Pat" (拍一拍) notifications
 */
class TodoStore {
  private projects: Project[] = [];
  private currentUser: User | null = null;
  private activeProjectId: string | null = null;
  private syncClient!: SyncClient;
  private fallbackChannel: BroadcastChannel | null = null;
  private listeners: Set<Listener> = new Set();
  private patCallbacks: Set<PatCallback> = new Set();
  private presenceMap: Map<string, PresenceInfo> = new Map();
  private version = 0;
  private toast: ToastState | null = null;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  private toastIdCounter = 0;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private presenceCheckTimer: ReturnType<typeof setInterval> | null = null;

  constructor() {
    this.loadProjects();
    this.loadUser();
    this.initSyncClient();
    this.startHeartbeat();
    this.startPresenceCheck();
    window.addEventListener('beforeunload', this.handleUnload);
  }

  // ---------------------------------------------------------------------------
  // React integration
  // ---------------------------------------------------------------------------

  /** Subscribe to store changes. Returns an unsubscribe function. */
  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** Monotonically increasing version used as useSyncExternalStore snapshot. */
  getVersion = (): number => this.version;

  private notify(): void {
    this.version++;
    this.listeners.forEach((l) => l());
  }

  // ---------------------------------------------------------------------------
  // localStorage persistence
  // ---------------------------------------------------------------------------

  private loadProjects(): void {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        this.projects = JSON.parse(raw) as Project[];
      }
    } catch {
      this.projects = [];
    }
  }

  private saveProjects(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.projects));
    } catch {
      // Storage may be full or unavailable; fail silently.
    }
  }

  private loadUser(): void {
    try {
      const raw = localStorage.getItem(USER_KEY);
      if (raw) {
        this.currentUser = JSON.parse(raw) as User;
      }
    } catch {
      this.currentUser = null;
    }
  }

  private saveUser(): void {
    if (this.currentUser) {
      localStorage.setItem(USER_KEY, JSON.stringify(this.currentUser));
    }
  }

  // ---------------------------------------------------------------------------
  // WebSocket synchronization (with BroadcastChannel fallback)
  // ---------------------------------------------------------------------------

  /**
   * Initialize the SyncClient with event callbacks.
   * The SyncClient auto-connects on construction.
   */
  private initSyncClient(): void {
    this.syncClient = new SyncClient({
      onMessage: (msg: SyncMessage) => {
        this.handleSyncMessage(msg);
      },
      onConnect: () => {
        // Close BroadcastChannel fallback since WebSocket is available
        this.closeFallbackChannel();
        // Send hello with current user identity (if set)
        if (this.currentUser) {
          this.syncClient.send({ type: 'hello', user: this.currentUser });
        }
      },
      onDisconnect: () => {
        // Enable BroadcastChannel fallback for cross-tab sync during outage
        this.initFallbackChannel();
      },
    });
  }

  /**
   * Initialize a BroadcastChannel fallback for cross-tab synchronization
   * when the WebSocket server is unavailable.
   */
  private initFallbackChannel(): void {
    if (typeof BroadcastChannel === 'undefined') return;
    if (this.fallbackChannel) return;
    this.fallbackChannel = new BroadcastChannel(CHANNEL_NAME);
    this.fallbackChannel.onmessage = (e: MessageEvent<SyncMessage>) => {
      this.handleSyncMessage(e.data);
    };
  }

  /** Close the BroadcastChannel fallback if it exists. */
  private closeFallbackChannel(): void {
    if (this.fallbackChannel) {
      this.fallbackChannel.close();
      this.fallbackChannel = null;
    }
  }

  /**
   * Send a sync message via the WebSocket (SyncClient). If the WebSocket
   * is not connected, the message is also sent via the BroadcastChannel
   * fallback for immediate cross-tab delivery, and queued in SyncClient
   * for server delivery upon reconnection.
   */
  private sendToServer(msg: SyncMessage): void {
    if (this.syncClient.isConnected()) {
      this.syncClient.send(msg);
    } else {
      // Queue for server delivery when reconnected
      this.syncClient.send(msg);
      // Also broadcast locally for immediate cross-tab sync during outage
      if (this.fallbackChannel) {
        this.fallbackChannel.postMessage(msg);
      }
    }
  }

  private handleSyncMessage(msg: SyncMessage): void {
    switch (msg.type) {
      case 'welcome': {
        const serverIds = new Set(msg.projects.map(p => p.id));
        for (const serverProject of msg.projects) {
          const idx = this.projects.findIndex((p) => p.id === serverProject.id);
          if (idx >= 0) {
            this.projects[idx] = serverProject;
          } else {
            this.projects.push(serverProject);
          }
        }
        // Remove stale projects: not returned by server AND user is not member/creator
        if (this.currentUser) {
          this.projects = this.projects.filter(p =>
            serverIds.has(p.id) ||
            p.members.some(m => m.id === this.currentUser!.id) ||
            p.createdBy === this.currentUser!.id
          );
        }
        this.saveProjects();
        this.notify();
        break;
      }
      case 'sync-project': {
        // Replace local project with server version (upsert)
        const idx = this.projects.findIndex((p) => p.id === msg.project.id);
        if (idx >= 0) {
          this.projects[idx] = msg.project;
        } else {
          this.projects.push(msg.project);
        }
        this.saveProjects();
        this.notify();
        break;
      }
      case 'join-project-result': {
        if (msg.result === 'joined' && msg.project) {
          const idx = this.projects.findIndex((p) => p.id === msg.project!.id);
          if (idx >= 0) {
            this.projects[idx] = msg.project;
          } else {
            this.projects.push(msg.project);
          }
          this.saveProjects();
          this.setActiveProject(msg.project.id);
        } else if (msg.result === 'full') {
          this.showToast('该项目已有 2 名成员，无法加入', 'error');
        } else if (msg.result === 'not-found') {
          this.showToast('邀请链接无效或项目不存在', 'error');
        }
        this.notify();
        break;
      }
      case 'project-update': {
        const idx = this.projects.findIndex((p) => p.id === msg.project.id);
        if (idx >= 0) {
          this.projects[idx] = msg.project;
        } else {
          this.projects.push(msg.project);
        }
        this.saveProjects();
        this.notify();
        break;
      }
      case 'project-delete': {
        this.projects = this.projects.filter((p) => p.id !== msg.projectId);
        if (this.activeProjectId === msg.projectId) {
          this.activeProjectId = null;
        }
        this.saveProjects();
        this.notify();
        break;
      }
      case 'pat': {
        if (this.currentUser && msg.toUserId === this.currentUser.id) {
          this.patCallbacks.forEach((cb) => cb(msg.fromUser));
        }
        break;
      }
      case 'presence': {
        this.presenceMap.set(msg.userId, {
          user: { id: msg.userId, nickname: msg.nickname, avatar: msg.avatar },
          lastSeen: Date.now(),
          projectId: msg.projectId,
        });
        this.notify();
        break;
      }
      case 'presence-leave': {
        this.presenceMap.delete(msg.userId);
        this.notify();
        break;
      }
      case 'error': {
        console.error('[sync] Server error:', msg.message);
        break;
      }
      default: {
        // hello, join-room, leave-room are client→server only; ignore
        break;
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Presence (online status)
  // ---------------------------------------------------------------------------

  private startHeartbeat(): void {
    this.heartbeatTimer = setInterval(() => {
      if (this.currentUser && this.activeProjectId) {
        this.sendToServer({
          type: 'presence',
          userId: this.currentUser.id,
          nickname: this.currentUser.nickname,
          avatar: this.currentUser.avatar,
          projectId: this.activeProjectId,
        });
      }
    }, HEARTBEAT_INTERVAL_MS);
  }

  private startPresenceCheck(): void {
    this.presenceCheckTimer = setInterval(() => {
      const now = Date.now();
      let changed = false;
      for (const [userId, info] of this.presenceMap) {
        if (now - info.lastSeen > PRESENCE_TIMEOUT_MS) {
          this.presenceMap.delete(userId);
          changed = true;
        }
      }
      if (changed) this.notify();
    }, PRESENCE_CHECK_INTERVAL_MS);
  }

  private handleUnload = (): void => {
    if (this.currentUser) {
      this.sendToServer({
        type: 'presence-leave',
        userId: this.currentUser.id,
        projectId: this.activeProjectId ?? '',
      });
    }
    this.syncClient.disconnect();
  };

  /** Check whether a given user is currently online (in any project). */
  isUserOnline(userId: string): boolean {
    if (this.currentUser?.id === userId) return true;
    const info = this.presenceMap.get(userId);
    if (!info) return false;
    return Date.now() - info.lastSeen < PRESENCE_TIMEOUT_MS;
  }

  /** Get all online members for a specific project. */
  getOnlineMembers(projectId: string): User[] {
    const now = Date.now();
    const online: User[] = [];
    const project = this.projects.find((p) => p.id === projectId);
    if (project && this.currentUser) {
      if (project.members.some((m) => m.id === this.currentUser!.id)) {
        online.push(this.currentUser);
      }
    }
    for (const [, info] of this.presenceMap) {
      if (
        info.projectId === projectId &&
        now - info.lastSeen < PRESENCE_TIMEOUT_MS &&
        !online.some((u) => u.id === info.user.id)
      ) {
        online.push(info.user);
      }
    }
    return online;
  }

  // ---------------------------------------------------------------------------
  // User management
  // ---------------------------------------------------------------------------

  getCurrentUser(): User | null {
    return this.currentUser;
  }

  setUser(user: User): void {
    this.currentUser = user;
    this.saveUser();
    // Notify server of the new user identity
    if (this.syncClient.isConnected()) {
      this.syncClient.send({ type: 'hello', user });
    }
    this.notify();
  }

  switchUser(): void {
    if (this.currentUser) {
      this.sendToServer({
        type: 'presence-leave',
        userId: this.currentUser.id,
        projectId: this.activeProjectId ?? '',
      });
    }
    this.currentUser = null;
    this.activeProjectId = null;
    localStorage.removeItem(USER_KEY);
    // Disconnect and reconnect to reset server-side connection state
    this.syncClient.disconnect();
    this.syncClient.connect();
    this.notify();
  }

  // ---------------------------------------------------------------------------
  // Navigation
  // ---------------------------------------------------------------------------

  getActiveProjectId(): string | null {
    return this.activeProjectId;
  }

  setActiveProject(projectId: string | null): void {
    const previousId = this.activeProjectId;
    this.activeProjectId = projectId;

    // Leave the previous room and announce departure
    if (previousId && previousId !== projectId) {
      this.syncClient.leaveRoom(previousId);
      if (this.currentUser) {
        this.sendToServer({
          type: 'presence-leave',
          userId: this.currentUser.id,
          projectId: previousId,
        });
      }
    }

    // Join the new room
    if (projectId && projectId !== previousId) {
      this.syncClient.joinRoom(projectId);
    }

    this.notify();
  }

  // ---------------------------------------------------------------------------
  // Project operations
  // ---------------------------------------------------------------------------

  getProjects(): Project[] {
    return this.projects;
  }

  getProject(projectId: string): Project | undefined {
    return this.projects.find((p) => p.id === projectId);
  }

  createProject(title: string, description: string, color: string): Project {
    const project: Project = {
      id: this.generateId(),
      title: title.trim(),
      description: description.trim(),
      color,
      inviteCode: this.generateInviteCode(),
      members: this.currentUser ? [this.currentUser] : [],
      todos: [],
      createdAt: Date.now(),
      createdBy: this.currentUser?.id ?? '',
    };
    this.projects.unshift(project);
    this.saveProjects();
    this.sendToServer({ type: 'project-update', project });
    this.notify();
    return project;
  }

  deleteProject(projectId: string): void {
    this.projects = this.projects.filter((p) => p.id !== projectId);
    if (this.activeProjectId === projectId) {
      this.activeProjectId = null;
    }
    this.saveProjects();
    this.sendToServer({ type: 'project-delete', projectId });
    this.notify();
  }

  /**
   * Join a project via invite link. Returns:
   * - 'joined' if the user successfully joined or was already a member
   * - 'full' if the project already has 2 members
   * - 'not-found' if the project does not exist
   * - 'no-user' if the user has not set up their identity
   */
  joinProject(projectId: string): 'joined' | 'full' | 'not-found' | 'no-user' {
    if (!this.currentUser) return 'no-user';
    const project = this.projects.find((p) => p.id === projectId);
    if (!project) return 'not-found';

    const isMember = project.members.some((m) => m.id === this.currentUser!.id);
    if (!isMember) {
      if (project.members.length >= 2) return 'full';
      project.members.push(this.currentUser);
      this.saveProjects();
      this.sendToServer({ type: 'project-update', project: this.cloneProject(project) });
    }

    this.activeProjectId = projectId;
    this.notify();
    return 'joined';
  }

  /**
   * Request to join a project via the server. Used when the project is not
   * in the local store (e.g., user clicked an invite link for the first time).
   * The result is handled in the 'join-project-result' sync message handler.
   */
  requestJoinProject(projectId: string): void {
    this.sendToServer({ type: 'join-project', projectId });
  }

  /** Build a shareable invite URL for the given project. */
  getInviteLink(project: Project): string {
    const base = window.location.origin + window.location.pathname;
    return `${base}#join=${project.id}`;
  }

  // ---------------------------------------------------------------------------
  // Todo operations
  // ---------------------------------------------------------------------------

  addTodo(
    projectId: string,
    title: string,
    description: string,
    priority: Priority,
  ): void {
    const project = this.projects.find((p) => p.id === projectId);
    if (!project || !this.currentUser) return;

    const todo: Todo = {
      id: this.generateId(),
      title: title.trim(),
      description: description.trim(),
      priority,
      status: 'todo',
      createdBy: this.currentUser.id,
      createdByName: this.currentUser.nickname,
      createdByAvatar: this.currentUser.avatar,
      createdAt: Date.now(),
      completedBy: '',
      completedByName: '',
      completedByAvatar: '',
      completedAt: 0,
      replies: [],
    };
    project.todos.push(todo);
    this.saveProjects();
    this.sendToServer({ type: 'project-update', project: this.cloneProject(project) });
    this.notify();
  }

  /** Toggle a todo between 'done' and 'todo'. */
  toggleTodo(projectId: string, todoId: string): void {
    const project = this.projects.find((p) => p.id === projectId);
    if (!project || !this.currentUser) return;
    const todo = project.todos.find((t) => t.id === todoId);
    if (!todo) return;

    if (todo.status === 'done') {
      todo.status = 'todo';
      todo.completedBy = '';
      todo.completedByName = '';
      todo.completedByAvatar = '';
      todo.completedAt = 0;
    } else {
      todo.status = 'done';
      todo.completedBy = this.currentUser.id;
      todo.completedByName = this.currentUser.nickname;
      todo.completedByAvatar = this.currentUser.avatar;
      todo.completedAt = Date.now();
    }
    this.saveProjects();
    this.sendToServer({ type: 'project-update', project: this.cloneProject(project) });
    this.notify();
  }

  setTodoStatus(projectId: string, todoId: string, status: TodoStatus): void {
    const project = this.projects.find((p) => p.id === projectId);
    if (!project || !this.currentUser) return;
    const todo = project.todos.find((t) => t.id === todoId);
    if (!todo) return;

    if (status === 'done') {
      todo.status = 'done';
      todo.completedBy = this.currentUser.id;
      todo.completedByName = this.currentUser.nickname;
      todo.completedByAvatar = this.currentUser.avatar;
      todo.completedAt = Date.now();
    } else {
      todo.status = status;
      if (todo.completedBy) {
        todo.completedBy = '';
        todo.completedByName = '';
        todo.completedByAvatar = '';
        todo.completedAt = 0;
      }
    }
    this.saveProjects();
    this.sendToServer({ type: 'project-update', project: this.cloneProject(project) });
    this.notify();
  }

  deleteTodo(projectId: string, todoId: string): void {
    const project = this.projects.find((p) => p.id === projectId);
    if (!project) return;
    project.todos = project.todos.filter((t) => t.id !== todoId);
    this.saveProjects();
    this.sendToServer({ type: 'project-update', project: this.cloneProject(project) });
    this.notify();
  }

  // ---------------------------------------------------------------------------
  // Emoji replies
  // ---------------------------------------------------------------------------

  addReply(projectId: string, todoId: string, emoji: string): void {
    const project = this.projects.find((p) => p.id === projectId);
    if (!project || !this.currentUser) return;
    const todo = project.todos.find((t) => t.id === todoId);
    if (!todo) return;

    todo.replies.push({
      emoji,
      userId: this.currentUser.id,
      userNickname: this.currentUser.nickname,
      userAvatar: this.currentUser.avatar,
      timestamp: Date.now(),
    });
    this.saveProjects();
    this.sendToServer({ type: 'project-update', project: this.cloneProject(project) });
    this.notify();
  }

  // ---------------------------------------------------------------------------
  // Pat (拍一拍)
  // ---------------------------------------------------------------------------

  sendPat(projectId: string, toUserId: string): void {
    if (!this.currentUser) return;
    this.sendToServer({
      type: 'pat',
      projectId,
      fromUser: this.currentUser,
      toUserId,
    });
  }

  /** Show a toast message that auto-dismisses after 3 seconds. */
  showToast(message: string, type: 'info' | 'error' | 'success' = 'info'): void {
    if (this.toastTimer) {
      clearTimeout(this.toastTimer);
    }
    this.toast = { message, type, id: ++this.toastIdCounter };
    this.toastTimer = setTimeout(() => {
      this.toast = null;
      this.notify();
    }, 3000);
    this.notify();
  }

  /** Get the current toast state (null if none). */
  getToast(): ToastState | null {
    return this.toast;
  }

  onPat(callback: PatCallback): () => void {
    this.patCallbacks.add(callback);
    return () => {
      this.patCallbacks.delete(callback);
    };
  }

  // ---------------------------------------------------------------------------
  // Utilities
  // ---------------------------------------------------------------------------

  private generateId(): string {
    return Date.now().toString(36) + Math.random().toString(36).substring(2, 9);
  }

  private generateInviteCode(): string {
    return Math.random().toString(36).substring(2, 8).toUpperCase();
  }

  /** Deep-clone a project so sync messages send a fresh reference. */
  private cloneProject(project: Project): Project {
    return {
      ...project,
      members: [...project.members],
      todos: project.todos.map((t) => ({ ...t, replies: [...t.replies] })),
    };
  }
}

/** Global singleton store instance. */
export const store = new TodoStore();

/**
 * React hook that re-renders the calling component whenever the store changes.
 * Uses useSyncExternalStore with a numeric version snapshot.
 */
export function useStoreVersion(): number {
  return useSyncExternalStore(store.subscribe, store.getVersion, store.getVersion);
}

// ---------------------------------------------------------------------------
// Formatting helpers
// ---------------------------------------------------------------------------

/** Format a timestamp as a human-readable relative time string (Chinese). */
export function formatRelativeTime(timestamp: number): string {
  if (!timestamp) return '';
  const diff = Date.now() - timestamp;
  const seconds = Math.floor(diff / 1000);
  if (seconds < 60) return '刚刚';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} 分钟前`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} 小时前`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} 天前`;
  const date = new Date(timestamp);
  return `${date.getMonth() + 1}月${date.getDate()}日`;
}

/** Compute progress statistics for a project. */
export function getProjectStats(project: Project): {
  total: number;
  done: number;
  inProgress: number;
  todo: number;
  percentage: number;
} {
  const total = project.todos.length;
  const done = project.todos.filter((t) => t.status === 'done').length;
  const inProgress = project.todos.filter((t) => t.status === 'in-progress').length;
  const todo = project.todos.filter((t) => t.status === 'todo').length;
  const percentage = total === 0 ? 0 : Math.round((done / total) * 100);
  return { total, done, inProgress, todo, percentage };
}
