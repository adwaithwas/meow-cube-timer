import { useEffect, useRef } from 'react';

interface KeyboardShortcutOptions {
  onSpace?: () => void;
  onEscape?: () => void;
}

export function useKeyboardShortcuts({ onSpace, onEscape }: KeyboardShortcutOptions = {}) {
  const onSpaceRef = useRef(onSpace);
  const onEscapeRef = useRef(onEscape);

  useEffect(() => {
    onSpaceRef.current = onSpace;
    onEscapeRef.current = onEscape;
  }, [onSpace, onEscape]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target?.isContentEditable
      ) {
        return;
      }

      if (event.code === 'Space' || event.key === ' ') {
        event.preventDefault();
        if (!event.repeat) {
          onSpaceRef.current?.();
        }
      } else if (event.key === 'Escape') {
        event.preventDefault();
        onEscapeRef.current?.();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);
}
