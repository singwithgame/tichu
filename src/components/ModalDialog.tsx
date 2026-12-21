import { useEffect, useId, useRef } from 'react';
import type { ReactNode } from 'react';

interface ModalDialogProps {
  open: boolean;
  title: string;
  /** Esc 또는 배경 클릭으로 닫기 허용 여부 (필수 선택 팝업은 false) */
  dismissible?: boolean;
  onClose?: () => void;
  children: ReactNode;
  maxWidth?: 'sm' | 'md' | 'lg';
}

/**
 * 네이티브 <dialog> 기반 접근성 모달 컴포넌트
 * - 브라우저 내장 top-layer, 포커스 트랩, Esc 닫기, ::backdrop을 그대로 활용합니다.
 */
export function ModalDialog({
  open,
  title,
  dismissible = false,
  onClose,
  children,
  maxWidth = 'md',
}: ModalDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;

    if (open && !el.open) {
      el.showModal();
    } else if (!open && el.open) {
      el.close();
    }
  }, [open]);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;

    const handleCancel = (e: Event) => {
      if (!dismissible) {
        e.preventDefault();
        return;
      }
      onClose?.();
    };

    const handleClose = () => {
      el.returnValue = '';
    };

    // Safari 등 closedby 미지원 브라우저용 바깥 클릭 닫기 폴백
    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      return (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      );
    };
    const handlePointerDown = (e: PointerEvent) => {
      pressedOutside = dismissible && isOutside(e);
    };
    const handlePointerUp = (e: PointerEvent) => {
      if (dismissible && pressedOutside && isOutside(e)) {
        el.close();
        onClose?.();
      }
      pressedOutside = false;
    };

    el.addEventListener('cancel', handleCancel);
    el.addEventListener('close', handleClose);
    el.addEventListener('pointerdown', handlePointerDown);
    el.addEventListener('pointerup', handlePointerUp);

    return () => {
      el.removeEventListener('cancel', handleCancel);
      el.removeEventListener('close', handleClose);
      el.removeEventListener('pointerdown', handlePointerDown);
      el.removeEventListener('pointerup', handlePointerUp);
    };
  }, [dismissible, onClose]);

  return (
    <dialog
      ref={dialogRef}
      className={`tichu-dialog tichu-dialog--${maxWidth}`}
      aria-labelledby={titleId}
      {...({ closedby: dismissible ? 'any' : 'none' } as Record<string, string>)}
    >
      <div className="tichu-dialog__header">
        <h1 id={titleId} className="tichu-dialog__title">
          {title}
        </h1>
        {dismissible && onClose && (
          <button
            type="button"
            className="tichu-dialog__close"
            onClick={onClose}
            aria-label="닫기"
          >
            ✕
          </button>
        )}
      </div>
      <div className="tichu-dialog__body">{children}</div>
    </dialog>
  );
}
