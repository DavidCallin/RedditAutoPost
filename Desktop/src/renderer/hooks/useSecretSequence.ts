import { useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';

const SEQUENCE_TIMEOUT_MS = 5000;

// Sequence: Ctrl+Tab, then M, then D, then P
type SequenceStep = 'ctrl-tab' | 'm' | 'd' | 'p';
const STEPS: SequenceStep[] = ['ctrl-tab', 'm', 'd', 'p'];

export function useSecretSequence() {
  const navigate = useNavigate();
  const stepRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const reset = useCallback(() => {
    stepRef.current = 0;
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      const isTyping = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' ||
        target.isContentEditable || target.closest('[contenteditable]');
      if (isTyping) {
        reset();
        return;
      }

      const currentStep = STEPS[stepRef.current];

      if (currentStep === 'ctrl-tab' && event.ctrlKey && event.key === 'Tab') {
        event.preventDefault();
        stepRef.current = 1;
        timerRef.current = setTimeout(reset, SEQUENCE_TIMEOUT_MS);
        return;
      }

      if (stepRef.current === 0) return;

      const key = event.key.toLowerCase();
      if (currentStep === 'm' && key === 'm') {
        stepRef.current = 2;
      } else if (currentStep === 'd' && key === 'd') {
        stepRef.current = 3;
      } else if (currentStep === 'p' && key === 'p') {
        reset();
        navigate('/advanced-settings');
      } else {
        reset();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      reset();
    };
  }, [navigate, reset]);
}
