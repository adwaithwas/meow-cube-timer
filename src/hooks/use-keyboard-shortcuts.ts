import { useEffect, useState } from 'react';

export function useKeyboardShortcuts() {
  const [isTyping, setIsTyping] = useState(false);

  const handleKeyDown = (event: KeyboardEvent) => {
    // Prevent keyboard shortcuts from triggering while typing in inputs
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) {
      if (event.key === ' ' || event.key === 'Enter' || event.key === 'Escape') {
        setIsTyping(true);
      }
    }
    
    // Spacebar - start/stop timer
    if (event.key === ' ') {
      event.preventDefault();
      // Dispatch a custom event or call a callback
    }
    
    // Escape key
    if (event.key === 'Escape') {
      event.preventDefault();
    }
  };

  useEffect(() => {
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);
}