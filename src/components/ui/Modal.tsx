import { useEffect, useRef, type ReactNode, type RefObject } from 'react';
import { useNativeBackHandler } from '../../hooks/useNativeBackHandler';

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  initialFocusRef?: RefObject<HTMLElement | null>;
  backHandlerPriority?: number;
  closeOnBackdropClick?: boolean;
  className?: string;
  children: ReactNode;
}

/**
 * Componente modale condiviso basato su `<dialog>` nativo:
 * - gestione Esc tramite evento `cancel`
 * - gestione tasto Indietro Android tramite `useNativeBackHandler`
 * - focus iniziale configurabile e ripristino focus alla chiusura
 * - animazione leggera rispettosa di `prefers-reduced-motion`
 */
export function Modal({
  isOpen,
  onClose,
  ariaLabel,
  ariaLabelledBy,
  initialFocusRef,
  backHandlerPriority = 60,
  closeOnBackdropClick = true,
  className = '',
  children,
}: ModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useNativeBackHandler(
    isOpen,
    () => {
      onCloseRef.current();
      return true;
    },
    backHandlerPriority,
  );

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }

    if (isOpen) {
      previousFocusRef.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;

      if (!dialog.open) {
        if (typeof dialog.showModal === 'function') {
          dialog.showModal();
        } else {
          dialog.setAttribute('open', '');
        }
      }

      const focusTarget = initialFocusRef?.current;
      if (focusTarget) {
        focusTarget.focus();
      }
      return;
    }

    if (dialog.open) {
      if (typeof dialog.close === 'function') {
        dialog.close();
      } else {
        dialog.removeAttribute('open');
      }
    }
    if (previousFocusRef.current && previousFocusRef.current.isConnected) {
      previousFocusRef.current.focus();
      previousFocusRef.current = null;
    }
  }, [initialFocusRef, isOpen]);

  useEffect(() => {
    const dialog = dialogRef.current;
    return () => {
      if (dialog?.open && typeof dialog.close === 'function') {
        dialog.close();
      }
    };
  }, []);

  if (!isOpen) {
    return null;
  }

  return (
    <dialog
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      onCancel={(e) => {
        e.preventDefault();
        onCloseRef.current();
      }}
      onClick={(e) => {
        if (closeOnBackdropClick && e.target === e.currentTarget) {
          onCloseRef.current();
        }
      }}
      className={`animate-modal-enter dojo-scroll m-auto max-h-[92dvh] max-w-[calc(100vw-2rem)] overflow-y-auto bg-transparent p-0 text-white outline-none backdrop:bg-black/85 backdrop:backdrop-blur-xs ${className}`}
    >
      {children}
    </dialog>
  );
}
