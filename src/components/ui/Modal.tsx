import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from '../../lib/emeraldIconSet';
import Button from './Button';
import { usesCustomWindowControls } from '../../lib/platform';
import { isHistoryButton } from '../../lib/mouseButtons';

interface ModalProps {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  widthClassName?: string;
  maxHeightClassName?: string;
  bodyClassName?: string;
  className?: string;
  /** The action row, pinned below the body whatever its height. */
  footer?: React.ReactNode;
  /** `false` removes every way out — no X, no Escape, no backdrop click. For a
   *  modal the app cannot continue past, such as the vault picker without a vault. */
  dismissible?: boolean;
}

/**
 * The open modals, the most recently opened on top. Escape belongs only to the
 * topmost; otherwise one press over a second modal (the
 * unlock over the vault picker) would close both. A topmost modal that cannot be closed
 * swallows Escape: the one below must not go either.
 */
interface OpenModal { close: () => void }
const openModals: OpenModal[] = [];

/** Whether at least one `Modal` is currently open; menus, dropdowns and pickers do not count. */
export function hasOpenModal(): boolean {
  return openModals.length > 0;
}

export const topModal = (): OpenModal | undefined => openModals[openModals.length - 1];

/** Closes what was opened over `modal` (the link picker's window), as its X would; one that cannot be closed stays. */
export function closeModalsAbove(modal: OpenModal | undefined): void {
  const at = modal ? openModals.lastIndexOf(modal) : -1;
  if (at !== -1) openModals.slice(at + 1).reverse().forEach((above) => above.close());
}

/**
 * Whether `el` lies under an open `Modal` that does not contain it — an
 * entry behind the task dialog opened from its sidebar. Window-wide input (a
 * file drop from the OS, ⌘F) then belongs to the modal, not to what it covers.
 * Asked of the DOM rather than `openModals`, since it needs `contains`; modals
 * portal into `body` in opening order, so the last backdrop is the topmost.
 */
export function isCoveredByModal(el: Element): boolean {
  const backdrops = document.querySelectorAll('.modal-backdrop');
  const top = backdrops[backdrops.length - 1];
  return !!top && !top.contains(el);
}

/**
 * Moves a modal by its header, with the window as the limit. Uses `left`/`top`
 * rather than a transform: a transform would become the containing block of any
 * `position: fixed` inside the modal. Written straight to the element: the
 * clamp measures the card, and through state a second move before the commit
 * would measure a position the offset has already left behind.
 */
function useModalDrag() {
  const cardRef = useRef<HTMLDivElement>(null);
  const offsetRef = useRef({ x: 0, y: 0 });

  const moveTo = useCallback((x: number, y: number) => {
    const card = cardRef.current;
    const bounds = card?.parentElement?.getBoundingClientRect();
    if (!card || !bounds) return;
    const rect = card.getBoundingClientRect();
    const left = rect.left - offsetRef.current.x;
    const top = rect.top - offsetRef.current.y;
    const next = {
      x: Math.max(bounds.left - left, Math.min(bounds.right - left - rect.width, x)),
      y: Math.max(bounds.top - top, Math.min(bounds.bottom - top - rect.height, y)),
    };
    offsetRef.current = next;
    card.style.left = `${next.x}px`;
    card.style.top = `${next.y}px`;
  }, []);

  // A smaller window, a taller card or a backdrop that clears the title bar
  // must not leave a moved modal outside.
  useEffect(() => {
    const card = cardRef.current;
    const clamp = () => moveTo(offsetRef.current.x, offsetRef.current.y);
    const observer = new ResizeObserver(clamp);
    if (card) observer.observe(card);
    if (card?.parentElement) observer.observe(card.parentElement);
    return () => observer.disconnect();
  }, [moveTo]);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return;
    const header = e.currentTarget;
    const startX = e.clientX - offsetRef.current.x;
    const startY = e.clientY - offsetRef.current.y;
    header.setPointerCapture(e.pointerId);
    const onMove = (move: PointerEvent) => moveTo(move.clientX - startX, move.clientY - startY);
    const onEnd = () => {
      header.removeEventListener('pointermove', onMove);
      header.removeEventListener('pointerup', onEnd);
      header.removeEventListener('pointercancel', onEnd);
    };
    header.addEventListener('pointermove', onMove);
    header.addEventListener('pointerup', onEnd);
    header.addEventListener('pointercancel', onEnd);
  };

  return { cardRef, onPointerDown };
}

export default function Modal({
  title,
  onClose,
  children,
  widthClassName = 'w-[480px]',
  maxHeightClassName,
  bodyClassName,
  className,
  footer,
  dismissible = true,
}: ModalProps) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const canClose = useRef(dismissible);
  canClose.current = dismissible;
  const [self] = useState<OpenModal>(() => ({ close: () => { if (canClose.current) closeRef.current(); } }));
  const { cardRef, onPointerDown } = useModalDrag();
  useEffect(() => {
    openModals.push(self);
    return () => {
      const at = openModals.lastIndexOf(self);
      if (at !== -1) openModals.splice(at, 1);
    };
  }, [self]);

  // One listener for the modal's life, calling the latest `onClose`: were it
  // added again whenever `onClose` changes (an inline arrow, on every render),
  // a render in the middle of an Escape — another listener on the same press
  // changing state, such as the block stack letting its block go — would
  // swap it out while the press is being dispatched, and the press would
  // skip it.
  useEffect(() => {
    if (!dismissible) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && topModal() === self) closeRef.current();
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [dismissible, self]);

  // A modal with no way out must not cover the title bar. On Windows
  // and Linux the window runs without system decoration, and there the bar *is*
  // dragging, minimising and closing. A backdrop over it, with no X, no
  // Escape and no backdrop click, would leave only Alt+F4. For closable
  // modals the full overlay stays: there the way out is the modal itself.
  const clearsTitleBar = !dismissible && usesCustomWindowControls;

  return createPortal(
    <div
      className={`fixed inset-x-0 bottom-0 ${clearsTitleBar ? 'top-10' : 'top-0'} z-50 flex items-center justify-center modal-backdrop backdrop-blur-sm p-4`}
      onMouseDown={(e) => {
        // A thumb button would otherwise close the modal and navigate back on release.
        if (dismissible && !isHistoryButton(e) && e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={cardRef}
        className={`modal-card relative ${widthClassName} ${maxHeightClassName ?? ''} flex flex-col${className ? ` ${className}` : ''}`}
      >
        <div className="modal-header" onPointerDown={onPointerDown}>
          <h2 className="min-w-0 truncate text-sm font-semibold text-primary">{title}</h2>
          {dismissible && (
            <Button onClick={onClose} variant="ghost" className="-mr-1.5 shrink-0">
              <X size={16} />
            </Button>
          )}
        </div>
        <div className="modal-sheet">
          <div className={bodyClassName ?? 'flex-1 overflow-y-auto'}>{children}</div>
        </div>
        {footer && <div className="modal-footer">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
