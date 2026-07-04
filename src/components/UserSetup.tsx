import { useState } from 'react';
import { store } from '../store';
import { AVATAR_OPTIONS } from '../types';

/**
 * First-time user setup screen.
 * Lets the user pick a nickname and an emoji avatar.
 */
export default function UserSetup() {
  const [nickname, setNickname] = useState('');
  const [selectedAvatar, setSelectedAvatar] = useState(AVATAR_OPTIONS[0]);
  const [error, setError] = useState('');

  const handleSubmit = (): void => {
    const trimmed = nickname.trim();
    if (!trimmed) {
      setError('请输入你的昵称');
      return;
    }
    if (trimmed.length > 16) {
      setError('昵称最多 16 个字符');
      return;
    }
    store.setUser({
      id: Date.now().toString(36) + Math.random().toString(36).substring(2, 9),
      nickname: trimmed,
      avatar: selectedAvatar,
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent): void => {
    if (e.key === 'Enter') handleSubmit();
  };

  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-12">
      <div className="w-full max-w-md animate-pop-in rounded-3xl bg-white/95 p-8 shadow-2xl backdrop-blur-sm">
        {/* Logo */}
        <div className="mb-6 text-center">
          <div className="mb-3 text-6xl">📝</div>
          <h1 className="text-2xl font-bold gradient-text">双人待办协同</h1>
          <p className="mt-2 text-sm text-gray-500">
            和小伙伴一起管理待办，实时同步，高效协作
          </p>
        </div>

        {/* Avatar picker */}
        <div className="mb-6">
          <label className="mb-3 block text-sm font-semibold text-gray-700">
            选择你的头像
          </label>
          <div className="grid grid-cols-5 gap-2">
            {AVATAR_OPTIONS.map((emoji) => (
              <button
                key={emoji}
                onClick={() => setSelectedAvatar(emoji)}
                className={`flex h-14 items-center justify-center rounded-xl text-2xl transition-all duration-200 ${
                  selectedAvatar === emoji
                    ? 'scale-110 bg-gradient-to-br from-violet-100 to-blue-100 ring-2 ring-violet-400'
                    : 'bg-gray-50 hover:scale-105 hover:bg-gray-100'
                }`}
                aria-label={`选择头像 ${emoji}`}
              >
                {emoji}
              </button>
            ))}
          </div>
        </div>

        {/* Nickname input */}
        <div className="mb-6">
          <label className="mb-2 block text-sm font-semibold text-gray-700">
            输入你的昵称
          </label>
          <input
            type="text"
            value={nickname}
            onChange={(e) => {
              setNickname(e.target.value);
              setError('');
            }}
            onKeyDown={handleKeyDown}
            placeholder="比如：小明"
            maxLength={16}
            className="w-full rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-gray-800 outline-none transition-all duration-200 focus:border-violet-400 focus:bg-white focus:ring-2 focus:ring-violet-100"
            autoFocus
          />
          {error && <p className="mt-2 text-sm text-red-500">{error}</p>}
        </div>

        {/* Submit */}
        <button
          onClick={handleSubmit}
          className="w-full rounded-xl bg-gradient-to-r from-violet-500 to-blue-500 py-3 font-semibold text-white shadow-lg transition-all duration-200 hover:from-violet-600 hover:to-blue-600 hover:shadow-xl active:scale-[0.98]"
        >
          开始使用 🚀
        </button>
      </div>
    </div>
  );
}
