/**
 * Type definitions for Duo Todo application.
 */

/** Application user. */
export interface User {
  id: string;
  nickname: string;
  avatar: string; // emoji character
}

/** Priority levels for a todo item. */
export type Priority = 'high' | 'medium' | 'low';

/** Lifecycle status of a todo item. */
export type TodoStatus = 'todo' | 'in-progress' | 'done';

/** A single emoji reaction on a todo item. */
export interface EmojiReply {
  emoji: string;
  userId: string;
  userNickname: string;
  userAvatar: string;
  timestamp: number;
}

/** A todo task within a project. */
export interface Todo {
  id: string;
  title: string;
  description: string;
  priority: Priority;
  status: TodoStatus;
  createdBy: string;
  createdByName: string;
  createdByAvatar: string;
  createdAt: number;
  completedBy: string;
  completedByName: string;
  completedByAvatar: string;
  completedAt: number;
  replies: EmojiReply[];
}

/** A collaboration project containing todos. */
export interface Project {
  id: string;
  title: string;
  description: string;
  color: string; // hex theme color
  inviteCode: string;
  members: User[];
  todos: Todo[];
  createdAt: number;
  createdBy: string;
}

/** Messages exchanged via WebSocket for cross-device real-time sync. */
export type SyncMessage =
  // Client → Server: data mutations & presence
  | { type: 'project-update'; project: Project }
  | { type: 'project-delete'; projectId: string }
  | { type: 'pat'; projectId: string; fromUser: User; toUserId: string }
  | { type: 'presence'; userId: string; nickname: string; avatar: string; projectId: string }
  | { type: 'presence-leave'; userId: string; projectId: string }
  // Client → Server: connection lifecycle
  | { type: 'hello'; user: User }
  | { type: 'join-room'; projectId: string }
  | { type: 'leave-room'; projectId: string }
  | { type: 'join-project'; projectId: string }
  // Server → Client: responses
  | { type: 'welcome'; projects: Project[] }
  | { type: 'sync-project'; project: Project }
  | { type: 'join-project-result'; result: 'joined' | 'full' | 'not-found'; project?: Project }
  | { type: 'error'; message: string };

/** Preset emoji avatars for user setup. */
export const AVATAR_OPTIONS: string[] = [
  '😀', '😎', '🤓', '🥳', '🦄', '🐱', '🐶', '🦊',
  '🐼', '🐨', '🦁', '🐯', '🐰', '🐸', '🐵', '🐧',
  '🦉', '🦋', '👾', '👻',
];

/** Quick-reply emoji for todo reactions. */
export const QUICK_EMOJIS: string[] = ['👍', '❤️', '🎉', '😂', '🔥', '😮', '👏', '💪'];

/** Project theme color presets. */
export const PROJECT_COLORS: { name: string; value: string }[] = [
  { name: '紫色', value: '#8b5cf6' },
  { name: '蓝色', value: '#3b82f6' },
  { name: '绿色', value: '#10b981' },
  { name: '玫红', value: '#f43f5e' },
  { name: '琥珀', value: '#f59e0b' },
  { name: '青色', value: '#06b6d4' },
  { name: '靛蓝', value: '#6366f1' },
  { name: '粉色', value: '#ec4899' },
];

/** Priority display metadata. */
export const PRIORITY_META: Record<Priority, { label: string; color: string; bg: string }> = {
  high: { label: '高', color: 'text-red-600', bg: 'bg-red-100' },
  medium: { label: '中', color: 'text-amber-600', bg: 'bg-amber-100' },
  low: { label: '低', color: 'text-green-600', bg: 'bg-green-100' },
};

/** Status display metadata. */
export const STATUS_META: Record<TodoStatus, { label: string; color: string; bg: string }> = {
  'todo': { label: '待办', color: 'text-gray-600', bg: 'bg-gray-100' },
  'in-progress': { label: '进行中', color: 'text-blue-600', bg: 'bg-blue-100' },
  'done': { label: '已完成', color: 'text-green-600', bg: 'bg-green-100' },
};
