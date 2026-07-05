import { store, useStoreVersion } from '../store';

/**
 * Global toast notification component.
 * Reads toast state from the store and renders a fixed-position banner.
 */
export default function Toast() {
  useStoreVersion();
  const toast = store.getToast();
  if (!toast) return null;

  const bgClass =
    toast.type === 'error' ? 'bg-red-500'
    : toast.type === 'success' ? 'bg-green-500'
    : 'bg-violet-500';

  return (
    <div
      key={toast.id}
      className={`fixed top-6 left-1/2 z-50 -translate-x-1/2 animate-slide-up rounded-xl ${bgClass} px-6 py-3 text-sm font-medium text-white shadow-lg`}
    >
      {toast.message}
    </div>
  );
}
