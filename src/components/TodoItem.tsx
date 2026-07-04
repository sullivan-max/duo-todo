import { useState } from 'react';
import { store, useStoreVersion, formatRelativeTime } from '../store';
import { PRIORITY_META, STATUS_META, QUICK_EMOJIS } from '../types';
import type { Todo, TodoStatus, Priority } from '../types';

interface TodoItemProps {
  todo: Todo;
  projectId: string;
  projectColor: string;
  currentUserId: string;
}

/** Status cycle order for clicking the status badge. */
const STATUS_CYCLE: TodoStatus[] = ['todo', 'in-progress', 'done'];

/**
 * A single todo item card with status control, emoji replies, and delete.
 */
export default function TodoItem({
  todo,
  projectId,
  projectColor,
  currentUserId,
}: TodoItemProps) {
  useStoreVersion();
  const [showReplies, setShowReplies] = useState(false);
  const isDone = todo.status === 'done';

  const handleToggle = (): void => {
    store.toggleTodo(projectId, todo.id);
  };

  const handleCycleStatus = (): void => {
    const currentIdx = STATUS_CYCLE.indexOf(todo.status);
    const nextStatus = STATUS_CYCLE[(currentIdx + 1) % STATUS_CYCLE.length];
    store.setTodoStatus(projectId, todo.id, nextStatus);
  };

  const handleDelete = (): void => {
    if (window.confirm('确定删除这条待办吗？')) {
      store.deleteTodo(projectId, todo.id);
    }
  };

  const handleEmojiReply = (emoji: string): void => {
    store.addReply(projectId, todo.id, emoji);
    setShowReplies(true);
  };

  return (
    <div
      className={`group overflow-hidden rounded-2xl bg-white shadow-md transition-all duration-200 hover:shadow-lg ${
        isDone ? 'opacity-70' : ''
      }`}
    >
      {/* Left color accent */}
      <div className="relative">
        <div
          className="absolute left-0 top-0 h-full w-1"
          style={{ backgroundColor: projectColor }}
        />

        <div className="p-4 pl-5">
          {/* Top row: checkbox + title + delete */}
          <div className="flex items-start gap-3">
            {/* Checkbox / status circle */}
            <button
              onClick={handleToggle}
              className={`mt-0.5 flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full border-2 transition-all duration-200 ${
                isDone
                  ? 'border-transparent text-white'
                  : 'border-gray-300 hover:border-violet-400'
              }`}
              style={isDone ? { backgroundColor: projectColor } : undefined}
              title={isDone ? '标记为待办' : '标记为完成'}
              aria-label={isDone ? '标记为待办' : '标记为完成'}
            >
              {isDone && (
                <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                </svg>
              )}
            </button>

            {/* Title + description */}
            <div className="min-w-0 flex-1">
              <p
                className={`text-sm font-medium text-gray-800 ${
                  isDone ? 'line-through text-gray-400' : ''
                }`}
              >
                {todo.title}
              </p>
              {todo.description && (
                <p className={`mt-0.5 text-xs text-gray-500 ${isDone ? 'line-through' : ''}`}>
                  {todo.description}
                </p>
              )}
            </div>

            {/* Delete button */}
            <button
              onClick={handleDelete}
              className="flex-shrink-0 rounded-lg p-1.5 text-gray-300 opacity-0 transition-all hover:bg-red-50 hover:text-red-500 group-hover:opacity-100"
              title="删除待办"
              aria-label="删除待办"
            >
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          {/* Meta row: priority + status + creator */}
          <div className="mt-2.5 flex flex-wrap items-center gap-2 pl-9">
            {/* Priority badge */}
            <span
              className={`rounded-md px-2 py-0.5 text-xs font-medium ${PRIORITY_META[todo.priority].bg} ${PRIORITY_META[todo.priority].color}`}
            >
              {PRIORITY_META[todo.priority].label}
            </span>

            {/* Status badge (clickable to cycle) */}
            <button
              onClick={handleCycleStatus}
              className={`rounded-md px-2 py-0.5 text-xs font-medium transition-all hover:scale-105 ${STATUS_META[todo.status].bg} ${STATUS_META[todo.status].color}`}
              title="点击切换状态"
            >
              {STATUS_META[todo.status].label}
            </button>

            {/* Creator info */}
            <span className="flex items-center gap-1 text-xs text-gray-400">
              <span>{todo.createdByAvatar}</span>
              <span>{todo.createdByName}</span>
              <span>· {formatRelativeTime(todo.createdAt)}</span>
            </span>

            {/* Completed by info */}
            {isDone && todo.completedByName && (
              <span className="flex items-center gap-1 text-xs text-green-500">
                <span>✓ {todo.completedByAvatar}</span>
                <span>{todo.completedByName}</span>
              </span>
            )}
          </div>

          {/* Emoji reply bar */}
          <div className="mt-2.5 flex items-center gap-1 pl-9">
            {QUICK_EMOJIS.map((emoji) => (
              <button
                key={emoji}
                onClick={() => handleEmojiReply(emoji)}
                className="rounded-lg px-1.5 py-0.5 text-base transition-all hover:scale-125 hover:bg-gray-100 active:scale-110"
                title={`回复 ${emoji}`}
              >
                {emoji}
              </button>
            ))}

            {/* Replies toggle */}
            {todo.replies.length > 0 && (
              <button
                onClick={() => setShowReplies(!showReplies)}
                className="ml-1 rounded-lg bg-gray-50 px-2 py-0.5 text-xs text-gray-500 transition-all hover:bg-gray-100"
              >
                {showReplies ? '收起' : ''} {todo.replies.length} 条回复
              </button>
            )}
          </div>

          {/* Replies list */}
          {showReplies && todo.replies.length > 0 && (
            <div className="mt-2 space-y-1.5 border-t border-gray-100 pl-9 pt-2">
              {todo.replies.map((reply, idx) => (
                <div
                  key={idx}
                  className="flex items-center gap-2 text-xs text-gray-500"
                >
                  <span className="text-base">{reply.userAvatar}</span>
                  <span className="font-medium text-gray-600">{reply.userNickname}</span>
                  <span className="text-lg">{reply.emoji}</span>
                  <span className="text-gray-400">{formatRelativeTime(reply.timestamp)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
