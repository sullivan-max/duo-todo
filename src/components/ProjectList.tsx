import { useEffect, useRef, useState } from 'react';
import { store, useStoreVersion, getProjectStats } from '../store';
import { PROJECT_COLORS } from '../types';
import type { Project } from '../types';

/**
 * Project list page — the landing page after user setup.
 * Shows all projects as cards and allows creating / deleting projects.
 */
export default function ProjectList() {
  useStoreVersion();
  const user = store.getCurrentUser()!;
  const projects = store.getProjects();
  const [showCreateModal, setShowCreateModal] = useState(false);

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Header */}
      <header className="mb-8 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/20 text-2xl backdrop-blur-sm">
            📝
          </div>
          <div>
            <h1 className="text-xl font-bold text-white">双人待办协同</h1>
            <p className="text-xs text-white/70">和伙伴一起高效协作</p>
          </div>
        </div>

        {/* User badge */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 rounded-full bg-white/20 px-4 py-2 backdrop-blur-sm">
            <span className="text-xl">{user.avatar}</span>
            <span className="text-sm font-medium text-white">{user.nickname}</span>
          </div>
          <button
            onClick={() => store.switchUser()}
            className="rounded-full bg-white/15 p-2.5 text-white transition-all hover:bg-white/25"
            title="切换用户"
            aria-label="切换用户"
          >
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
            </svg>
          </button>
        </div>
      </header>

      {/* Projects grid */}
      {projects.length === 0 ? (
        <EmptyState onCreate={() => setShowCreateModal(true)} />
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {/* Create new project card */}
          <button
            onClick={() => setShowCreateModal(true)}
            className="flex min-h-[180px] flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-white/30 bg-white/5 p-6 text-white/80 transition-all duration-200 hover:scale-[1.02] hover:border-white/50 hover:bg-white/10"
          >
            <span className="text-4xl">➕</span>
            <span className="font-medium">创建新项目</span>
          </button>

          {/* Project cards */}
          {projects.map((project) => (
            <ProjectCard key={project.id} project={project} />
          ))}
        </div>
      )}

      {/* Create project modal */}
      {showCreateModal && (
        <CreateProjectModal onClose={() => setShowCreateModal(false)} />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// ProjectCard
// ---------------------------------------------------------------------------

function ProjectCard({ project }: { project: Project }) {
  const stats = getProjectStats(project);
  const user = store.getCurrentUser()!;
  const isMember = project.members.some((m) => m.id === user.id);
  const onlineMembers = store.getOnlineMembers(project.id);

  const handleClick = (): void => {
    store.setActiveProject(project.id);
  };

  const handleDelete = (e: React.MouseEvent): void => {
    e.stopPropagation();
    if (window.confirm(`确定删除项目「${project.title}」吗？所有待办将一并删除。`)) {
      store.deleteProject(project.id);
    }
  };

  return (
    <div
      onClick={handleClick}
      className="group relative cursor-pointer overflow-hidden rounded-2xl bg-white p-5 shadow-lg transition-all duration-200 hover:scale-[1.02] hover:shadow-xl"
    >
      {/* Color accent bar */}
      <div
        className="absolute left-0 top-0 h-full w-1.5"
        style={{ backgroundColor: project.color }}
      />

      {/* Header */}
      <div className="mb-3 flex items-start justify-between pl-2">
        <div className="flex-1">
          <h3 className="text-base font-bold text-gray-800">{project.title}</h3>
          {project.description && (
            <p className="mt-1 line-clamp-2 text-xs text-gray-500">{project.description}</p>
          )}
        </div>
        <button
          onClick={handleDelete}
          className="ml-2 flex-shrink-0 rounded-lg p-1.5 text-gray-300 opacity-0 transition-all hover:bg-red-50 hover:text-red-500 group-hover:opacity-100"
          title="删除项目"
          aria-label="删除项目"
        >
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6M1 7h22M9 7V4a1 1 0 011-1h4a1 1 0 011 1v3" />
          </svg>
        </button>
      </div>

      {/* Members */}
      <div className="mb-3 flex items-center gap-2 pl-2">
        <div className="flex -space-x-2">
          {project.members.map((member) => (
            <div
              key={member.id}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-gray-100 text-base ring-2 ring-white"
              title={member.nickname}
            >
              {member.avatar}
            </div>
          ))}
          {project.members.length < 2 && (
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-gray-50 text-xs text-gray-400 ring-2 ring-white">
              +
            </div>
          )}
        </div>
        <span className="text-xs text-gray-400">
          {project.members.length}/2 成员
          {onlineMembers.length > 0 && (
            <span className="ml-1 text-green-500">· {onlineMembers.length} 在线</span>
          )}
        </span>
      </div>

      {/* Progress bar */}
      <div className="pl-2">
        <div className="mb-1.5 flex items-center justify-between text-xs">
          <span className="text-gray-400">{stats.done}/{stats.total} 完成</span>
          <span className="font-semibold text-gray-600">{stats.percentage}%</span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-gray-100">
          <div
            className="h-full rounded-full transition-all duration-500"
            style={{
              width: `${stats.percentage}%`,
              backgroundColor: project.color,
            }}
          />
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// CreateProjectModal
// ---------------------------------------------------------------------------

function CreateProjectModal({ onClose }: { onClose: () => void }) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [color, setColor] = useState(PROJECT_COLORS[0].value);
  const [error, setError] = useState('');
  const titleRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    titleRef.current?.focus();
  }, []);

  const handleCreate = (): void => {
    if (!title.trim()) {
      setError('请输入项目标题');
      return;
    }
    const project = store.createProject(title, description, color);
    store.setActiveProject(project.id);
    onClose();
  };

  const handleKeyDown = (e: React.KeyboardEvent): void => {
    if (e.key === 'Escape') onClose();
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/30 px-4 backdrop-blur-sm animate-fade-in"
      onClick={onClose}
      onKeyDown={handleKeyDown}
    >
      <div
        className="w-full max-w-md animate-pop-in rounded-3xl bg-white p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="mb-5 text-lg font-bold text-gray-800">创建新项目 ✨</h2>

        {/* Title */}
        <div className="mb-4">
          <label className="mb-1.5 block text-sm font-medium text-gray-600">项目标题</label>
          <input
            ref={titleRef}
            type="text"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              setError('');
            }}
            onKeyDown={(e) => e.key === 'Enter' && handleCreate()}
            placeholder="比如：周末旅行计划"
            maxLength={30}
            className="w-full rounded-xl border border-gray-200 bg-gray-50 px-4 py-2.5 text-gray-800 outline-none transition-all focus:border-violet-400 focus:bg-white focus:ring-2 focus:ring-violet-100"
          />
        </div>

        {/* Description */}
        <div className="mb-4">
          <label className="mb-1.5 block text-sm font-medium text-gray-600">项目描述（可选）</label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="简单描述一下这个项目..."
            maxLength={100}
            rows={2}
            className="w-full resize-none rounded-xl border border-gray-200 bg-gray-50 px-4 py-2.5 text-gray-800 outline-none transition-all focus:border-violet-400 focus:bg-white focus:ring-2 focus:ring-violet-100"
          />
        </div>

        {/* Color picker */}
        <div className="mb-6">
          <label className="mb-2 block text-sm font-medium text-gray-600">主题色</label>
          <div className="flex flex-wrap gap-2">
            {PROJECT_COLORS.map((c) => (
              <button
                key={c.value}
                onClick={() => setColor(c.value)}
                className={`h-9 w-9 rounded-full transition-all duration-200 ${
                  color === c.value ? 'scale-110 ring-2 ring-gray-400 ring-offset-2' : 'hover:scale-105'
                }`}
                style={{ backgroundColor: c.value }}
                title={c.name}
                aria-label={`选择颜色 ${c.name}`}
              />
            ))}
          </div>
        </div>

        {error && <p className="mb-3 text-sm text-red-500">{error}</p>}

        {/* Actions */}
        <div className="flex gap-3">
          <button
            onClick={onClose}
            className="flex-1 rounded-xl bg-gray-100 py-2.5 font-medium text-gray-600 transition-all hover:bg-gray-200"
          >
            取消
          </button>
          <button
            onClick={handleCreate}
            className="flex-1 rounded-xl bg-gradient-to-r from-violet-500 to-blue-500 py-2.5 font-semibold text-white shadow-lg transition-all hover:from-violet-600 hover:to-blue-600 active:scale-[0.98]"
          >
            创建
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// EmptyState
// ---------------------------------------------------------------------------

function EmptyState({ onCreate }: { onCreate: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-3xl bg-white/10 py-20 text-center backdrop-blur-sm">
      <div className="mb-4 text-7xl animate-wiggle">📋</div>
      <h2 className="mb-2 text-xl font-bold text-white">还没有项目</h2>
      <p className="mb-6 text-sm text-white/70">创建第一个项目，邀请小伙伴一起开始协作吧！</p>
      <button
        onClick={onCreate}
        className="rounded-xl bg-white px-6 py-3 font-semibold text-violet-600 shadow-lg transition-all hover:scale-105 hover:shadow-xl active:scale-95"
      >
        ➕ 创建第一个项目
      </button>
    </div>
  );
}
