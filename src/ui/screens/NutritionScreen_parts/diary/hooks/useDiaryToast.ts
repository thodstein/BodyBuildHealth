import { useState, useCallback, useRef, useEffect } from 'react';

export function useDiaryToast() {
  const [toast, setToast] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      setToast(null);
    }, 2500);
  }, []);

  const safeSet = useCallback((key: string, data: any) => { try { localStorage.setItem(key, JSON.stringify(data)); } catch {} }, []);
  return { toast, showToast, safeSet };
}
