import { useCallback, useEffect, useState } from 'react';
import { triggerPrint } from '../utils/exportUtils';

export function usePrintRecord<T>() {
  const [printItem, setPrintItem] = useState<T | null>(null);

  const clearPrint = useCallback(() => {
    if (typeof document !== 'undefined') {
      delete document.body.dataset.printSheet;
    }
    setPrintItem(null);
  }, []);

  useEffect(() => {
    if (!printItem || typeof window === 'undefined') return;
    document.body.dataset.printSheet = 'true';

    let timer: ReturnType<typeof setTimeout> | undefined;
    const raf = window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        triggerPrint();
        // Fallback cleanup in case headless/iframe environments do not dispatch afterprint
        timer = setTimeout(clearPrint, 1200);
      });
    });

    const handleAfterPrint = () => clearPrint();
    window.addEventListener('afterprint', handleAfterPrint);

    return () => {
      window.cancelAnimationFrame(raf);
      if (timer) clearTimeout(timer);
      window.removeEventListener('afterprint', handleAfterPrint);
    };
  }, [printItem, clearPrint]);

  return {
    printItem,
    requestPrint: (item: T) => setPrintItem(item),
    clearPrint,
  };
}
