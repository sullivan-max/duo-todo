import { useEffect, useState } from 'react';
import { store } from '../store';
import type { User } from '../types';

interface PatData {
  fromUser: User;
  id: number;
}

/**
 * Global overlay that shows a playful "pat" animation when another user
 * sends a pat via BroadcastChannel. Auto-dismisses after 3 seconds.
 */
export default function PatAnimation() {
  const [pats, setPats] = useState<PatData[]>([]);

  useEffect(() => {
    const unsubscribe = store.onPat((fromUser: User) => {
      const id = Date.now() + Math.random();
      setPats((prev) => [...prev, { fromUser, id }]);
      // Auto-dismiss after 3 seconds
      setTimeout(() => {
        setPats((prev) => prev.filter((p) => p.id !== id));
      }, 3000);
    });
    return unsubscribe;
  }, []);

  if (pats.length === 0) return null;

  return (
    <div className="pointer-events-none fixed inset-0 z-50 flex flex-col items-center justify-center gap-4">
      {pats.map((pat) => (
        <div
          key={pat.id}
          className="flex flex-col items-center gap-3 animate-pop-in"
        >
          {/* Ripple rings */}
          <div className="relative flex items-center justify-center">
            <div className="absolute h-20 w-20 rounded-full bg-yellow-300/40 animate-pulse-ring" />
            <div
              className="absolute h-20 w-20 rounded-full bg-yellow-300/30 animate-pulse-ring"
              style={{ animationDelay: '0.3s' }}
            />
            {/* Hand emoji with bounce */}
            <div className="relative flex h-20 w-20 items-center justify-center rounded-full bg-gradient-to-br from-yellow-300 to-amber-400 text-5xl shadow-xl animate-pat-bounce">
              👋
            </div>
          </div>

          {/* Sender info */}
          <div className="animate-slide-up rounded-2xl bg-white px-6 py-3 shadow-2xl">
            <div className="flex items-center gap-2">
              <span className="text-2xl">{pat.fromUser.avatar}</span>
              <span className="text-sm font-bold text-gray-700">
                {pat.fromUser.nickname}
              </span>
              <span className="text-sm text-gray-400">拍了拍你</span>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
