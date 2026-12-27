import { useEffect, useState } from 'react';

const CONSULTA = '(min-width: 1024px) and (pointer: fine)';

/** true só no computador. Reage a mudanças de tamanho e de ponteiro. */
export function useRecursosDesktop(): boolean {
  const [desktop, setDesktop] = useState(() => window.matchMedia?.(CONSULTA).matches ?? false);
  useEffect(() => {
    const mq = window.matchMedia?.(CONSULTA);
    if (!mq) return;
    const mudou = () => setDesktop(mq.matches);
    mudou();
    mq.addEventListener('change', mudou);
    return () => mq.removeEventListener('change', mudou);
  }, []);
  return desktop;
}
