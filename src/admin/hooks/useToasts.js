import { useCallback, useRef, useState } from 'react';

// Small, self-contained toast store for the admin area. The public site
// has its own (src/main.jsx's notify/toasts, rendered by its own
// ToastRegion inside <Layout>) but the admin area never mounts <Layout>,
// so it needs its own — this intentionally does not share state with it.
export function useToasts() {
  const [toasts, setToasts] = useState([]);
  const idRef = useRef(0);

  const notify = useCallback((text, opts = {}) => {
    const id = (idRef.current += 1);
    setToasts((t) => [...t.slice(-2), { id, text, tone: opts.tone || 'default' }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), opts.duration || 4200);
  }, []);

  const dismissToast = useCallback((id) => setToasts((t) => t.filter((x) => x.id !== id)), []);

  return { toasts, notify, dismissToast };
}
