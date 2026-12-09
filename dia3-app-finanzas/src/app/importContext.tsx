import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { navigate } from './router';

// Archivo pendiente de importar: lo deja el overlay de arrastrar (en cualquier pantalla) y lo recoge Importar.

interface ImportCtx {
  pending: File | null;
  setPending: (f: File | null) => void;
}

const Ctx = createContext<ImportCtx>({ pending: null, setPending: () => {} });

export function ImportProvider({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const [pending, setPending] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const depth = useRef(0);

  useEffect(() => {
    if (!enabled) return;
    const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files');
    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth.current++;
      setDragging(true);
    };
    const over = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault();
    };
    const leave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth.current = Math.max(0, depth.current - 1);
      if (depth.current === 0) setDragging(false);
    };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth.current = 0;
      setDragging(false);
      const f = e.dataTransfer?.files?.[0];
      if (f) {
        setPending(f);
        navigate('importar');
      }
    };
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragover', over);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragover', over);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('drop', drop);
    };
  }, [enabled]);

  return (
    <Ctx.Provider value={{ pending, setPending }}>
      {children}
      {dragging && (
        <div className="drop-overlay" aria-hidden="true">
          <div className="drop-frame">
            <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 3v12M7 8l5-5 5 5M5 21h14" />
            </svg>
            <strong>Suelta tu CSV</strong>
            <span className="muted">Lo importamos y categorizamos al momento</span>
          </div>
        </div>
      )}
    </Ctx.Provider>
  );
}

export const useImportFile = () => useContext(Ctx);
