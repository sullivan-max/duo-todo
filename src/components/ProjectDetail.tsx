import { useEffect, useRef, useState } from 'react';
import { store, useStoreVersion, getProjectStats, formatRelativeTime } from '../store';
import { PRIORITY_META } from '../types';
import type { Project, Priority } from '../types';
import TodoItem from './TodoItem';

/**
 * Project detail page — shows todos, members, progress, and collaboration tools.
 */
export default function ProjectDetail({ project }: { project: Project }) {
  useStoreVersion();
  const user = store.getCurrentUser()!;
  const stats = getProjectStats(project);
  const [patDisabled, setPatDisabled] = useState(false);
  const [newTodoTitle, setNewTodoTitle] = useState('');
  const [newTodoDesc, setNewTodoDesc] = useState('');
  const [newTodoPriority, setNewTodoPriority] = useState<Priority>('medium');
  const [showDescInput, setShowDescInput] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Sort todos: in-progress first, then todo, then done; within same status, higher priority first.
  const priorityOrder: Record<Priority, number> = { high: 0, medium: 1, low: 2 };
  const statusOrder = { 'in-progress': 0, 'todo': 1, 'done': 2 };
  const sortedTodos = [...project.todos].sort((a, b) => {
    if (statusOrder[a.status] !== statusOrder[b.status]) {
      return statusOrder[a.status] - statusOrder[b.status];
    }
    return priorityOrder[a.priority] - priorityOrder[b.priority];
  });

  const otherMembers = project.members.filter((m) => m.id !== user.id);

  const handleAddTodo = (): void => {
    if (!newTodoTitle.trim()) return;
    store.addTodo(project.id, newTodoTitle, newTodoDesc, newTodoPriority);
    setNewTodoTitle('');
    setNewTodoDesc('');
    setShowDescInput(false);
    setNewTodoPriority('medium');
    inputRef.current?.focus();
  };

  const handleCopyLink = async (): Promise<void> => {
    const link = store.getInviteLink(project);
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      const textArea = document.createElement('textarea');
      textArea.value = link;
      document.body.appendChild(textArea);
      textArea.select();
      document.execCommand('copy');
      document.body.removeChild(textArea);
    }
    store.showToast('邀请链接已复制', 'success');
  };

  const handlePat = (): void => {
    if (patDisabled || otherMembers.length === 0) return;
    store.sendPat(project.id, otherMembers[0].id);
    store.showToast(`已拍一拍 ${otherMembers[0].nickname}`, 'info');
    setPatDisabled(true);
    setTimeout(() => setPatDisabled(false), 2000);
  };

  const handleBack = (): void => {
    store.setActiveProject(null);
  };

  const handleKeyDown = (e: React.KeyboardEvent): void => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleAddTodo();
    }
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
      {/* Header */}
      <div className="mb-5 flex items-center gap-3">
        <button
          onClick={handleBack}
          className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/20 text-white backdrop-blur-sm transition-all hover:bg-white/30 active:scale-95"
          title="返回"
          aria-label="返回项目列表"
        >
          <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
          </svg>
        </button>
        <div className="flex-1">
          <div className="flex items-center gap-2">
            <div className="h-3 w-3 rounded-full" style={{ backgroundColor: project.color }} />
            <h1 className="text-lg font-bold text-white">{project.title}</h1>
          </div>
          {project.description && (
            <p className="mt-0.5 text-sm text-white/70">{project.description}</p>
          )}
        </div>
      </div>

      {/* Members + Invite */}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        {/* Member chips */}
        <div className="flex items-center gap-2">
          {project.members.map((member) => {
            const online = store.isUserOnline(member.id);
            return (
              <div
                key={member.id}
                className="flex items-center gap-2 rounded-full bg-white/15 py-1.5 pl-2.5 pr-3 backdrop-blur-sm"
              >
                <div className="relative">
                  <span className="text-lg">{member.avatar}</span>
                  <span
                    className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-violet-500 ${
                      online ? 'bg-green-400' : 'bg-gray-400'
                    }`}
                  />
                </div>
                <span className="text-xs font-medium text-white">{member.nickname}</span>
                {member.id === user.id && (
                  <span className="text-xs text-white/50">(我)</span>
                )}
              </div>
            );
          })}
        </div>

        {/* Invite button — only show when project has space for another member */}
        {project.members.length < 2 && (
          <button
            onClick={handleCopyLink}
            className="ml-auto flex items-center gap-1.5 rounded-full bg-white/20 px-4 py-2 text-sm font-medium text-white backdrop-blur-sm transition-all hover:bg-white/30 active:scale-95"
          >
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101" />
              <path strokeLinecap="round" strokeLinejoin="round" d="M10.172 13.828a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
            </svg>
            邀请小伙伴加入
          </button>
        )}

        {/* Pat button */}
        {otherMembers.length > 0 && (
          <button
            onClick={handlePat}
            disabled={patDisabled}
            className={`flex items-center gap-1.5 rounded-full bg-yellow-400/30 px-4 py-2 text-sm font-medium text-white backdrop-blur-sm transition-all hover:bg-yellow-400/40 active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed ${project.members.length >= 2 ? 'ml-auto' : ''}`}
            title={`拍一拍 ${otherMembers[0].nickname}`}
          >
            👋 拍一拍
          </button>
        )}
      </div>

      {/* Progress card */}
      <div className="mb-5 rounded-2xl bg-white/95 p-5 shadow-lg backdrop-blur-sm">
        <div className="mb-3 flex items-center justify-between">
          <span className="text-sm font-semibold text-gray-700">项目进度</span>
          <span className="text-sm font-bold text-gray-800">{stats.percentage}%</span>
        </div>
        <div className="mb-4 h-3 overflow-hidden rounded-full bg-gray-100">
          <div
            className="h-full rounded-full transition-all duration-500"
            style={{
              width: `${stats.percentage}%`,
              backgroundColor: project.color,
            }}
          />
        </div>
        {/* Stats */}
        <div className="grid grid-cols-4 gap-3">
          <StatBox label="总任务" value={stats.total} color="text-gray-700" bg="bg-gray-50" />
          <StatBox label="待办" value={stats.todo} color="text-gray-600" bg="bg-gray-50" />
          <StatBox label="进行中" value={stats.inProgress} color="text-blue-600" bg="bg-blue-50" />
          <StatBox label="已完成" value={stats.done} color="text-green-600" bg="bg-green-50" />
        </div>
      </div>

      {/* New todo input */}
      <div className="mb-5 rounded-2xl bg-white/95 p-4 shadow-lg backdrop-blur-sm">
        <div className="flex items-center gap-3">
          <input
            ref={inputRef}
            type="text"
            value={newTodoTitle}
            onChange={(e) => setNewTodoTitle(e.target.value)}
            onKeyDown={handleKeyDown}
            onFocus={() => setShowDescInput(true)}
            placeholder="添加一条待办..."
            maxLength={50}
            className="flex-1 bg-transparent text-gray-800 outline-none placeholder:text-gray-400"
          />
          <button
            onClick={() => setShowDescInput(!showDescInput)}
            className={`rounded-lg p-2 text-sm transition-all ${
              showDescInput ? 'bg-violet-100 text-violet-600' : 'text-gray-400 hover:bg-gray-100'
            }`}
            title="添加描述"
            aria-label="添加描述"
          >
            📝
          </button>
          <button
            onClick={handleAddTodo}
            disabled={!newTodoTitle.trim()}
            className="rounded-xl bg-gradient-to-r from-violet-500 to-blue-500 px-5 py-2 text-sm font-semibold text-white shadow-md transition-all hover:from-violet-600 hover:to-blue-600 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
          >
            添加
          </button>
        </div>

        {/* Expandable description + priority */}
        {showDescInput && (
          <div className="mt-3 animate-slide-up space-y-3 border-t border-gray-100 pt-3">
            <input
              type="text"
              value={newTodoDesc}
              onChange={(e) => setNewTodoDesc(e.target.value)}
              placeholder="描述（可选）"
              maxLength={100}
              className="w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-700 outline-none focus:border-violet-400 focus:bg-white"
            />
            <div className="flex items-center gap-2">
              <span className="text-xs text-gray-500">优先级：</span>
              {(['high', 'medium', 'low'] as Priority[]).map((p) => (
                <button
                  key={p}
                  onClick={() => setNewTodoPriority(p)}
                  className={`rounded-lg px-3 py-1 text-xs font-medium transition-all ${
                    newTodoPriority === p
                      ? `${PRIORITY_META[p].bg} ${PRIORITY_META[p].color} ring-1 ring-current`
                      : 'bg-gray-50 text-gray-400 hover:bg-gray-100'
                  }`}
                >
                  {PRIORITY_META[p].label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Todo list */}
      <div className="space-y-3">
        {sortedTodos.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl bg-white/10 py-16 text-center backdrop-blur-sm">
            <div className="mb-3 text-5xl">🌱</div>
            <p className="text-sm font-medium text-white/80">还没有待办事项</p>
            <p className="mt-1 text-xs text-white/50">添加第一条待办开始协作吧！</p>
          </div>
        ) : (
          sortedTodos.map((todo) => (
            <TodoItem
              key={todo.id}
              todo={todo}
              projectId={project.id}
              projectColor={project.color}
              currentUserId={user.id}
            />
          ))
        )}
      </div>

      {/* Footer info */}
      <p className="mt-6 text-center text-xs text-white/40">
        创建于 {formatRelativeTime(project.createdAt)} · 邀请码：{project.inviteCode}
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// StatBox helper
// ---------------------------------------------------------------------------

function StatBox({
  label,
  value,
  color,
  bg,
}: {
  label: string;
  value: number;
  color: string;
  bg: string;
}) {
  return (
    <div className={`rounded-xl ${bg} p-3 text-center`}>
      <div className={`text-2xl font-bold ${color}`}>{value}</div>
      <div className="text-xs text-gray-500">{label}</div>
    </div>
  );
}
