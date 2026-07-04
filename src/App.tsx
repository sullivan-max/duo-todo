import { useEffect, useState } from 'react';
import { store, useStoreVersion } from './store';
import UserSetup from './components/UserSetup';
import ProjectList from './components/ProjectList';
import ProjectDetail from './components/ProjectDetail';
import PatAnimation from './components/PatAnimation';

/**
 * Root application component.
 * Handles simple hash-based routing between:
 * - UserSetup (no user identity)
 * - ProjectList (user exists, no active project)
 * - ProjectDetail (user exists, active project selected)
 */
export default function App() {
  useStoreVersion();
  const user = store.getCurrentUser();
  const activeProjectId = store.getActiveProjectId();
  const [joinError, setJoinError] = useState<string>('');

  // Process invite link from URL hash when user becomes available.
  useEffect(() => {
    if (!user) return;
    const hash = window.location.hash;
    const match = hash.match(/#join=(.+)/);
    if (!match) return;

    const projectId = match[1];
    const result = store.joinProject(projectId);
    // Clear the hash so a refresh doesn't re-trigger join.
    window.location.hash = '';

    if (result === 'not-found') {
      setJoinError('邀请链接无效或项目不存在');
      setTimeout(() => setJoinError(''), 4000);
    } else if (result === 'full') {
      setJoinError('该项目已有 2 名成员，无法加入');
      setTimeout(() => setJoinError(''), 4000);
    }
  }, [user]);

  return (
    <div className="min-h-screen bg-gradient-to-br from-violet-500 via-purple-500 to-blue-500">
      {/* Decorative background blobs */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-40 -right-40 h-96 w-96 rounded-full bg-pink-400/20 blur-3xl" />
        <div className="absolute top-1/2 -left-40 h-96 w-96 rounded-full bg-blue-400/20 blur-3xl" />
        <div className="absolute -bottom-40 right-1/3 h-96 w-96 rounded-full bg-violet-400/20 blur-3xl" />
      </div>

      {/* Join error toast */}
      {joinError && (
        <div className="fixed top-6 left-1/2 z-50 -translate-x-1/2 animate-slide-up rounded-xl bg-red-500 px-6 py-3 text-sm font-medium text-white shadow-lg">
          {joinError}
        </div>
      )}

      {/* Main content */}
      <div className="relative z-10">
        {!user ? (
          <UserSetup />
        ) : activeProjectId && store.getProject(activeProjectId) ? (
          <ProjectDetail project={store.getProject(activeProjectId)!} />
        ) : (
          <ProjectList />
        )}
      </div>

      {/* Global pat animation overlay */}
      <PatAnimation />
    </div>
  );
}
