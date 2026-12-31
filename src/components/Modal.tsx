// src/components/Modal.tsx
import React, { useEffect, useRef } from 'react';
import ReactDOM from 'react-dom';

type ModalProps = {
  /** When true, mounts the modal */
  open: boolean;
  /** Close callback (ESC, backdrop, or Close button) */
  onClose: () => void;
  /** Optional heading; can be string or JSX node */
  title?: React.ReactNode;
  /** Your content (detail component) */
  children: React.ReactNode;

  /**
   * If provided, we will portal into this container instead of #modal-root/body.
   * This lets us cover a specific region (e.g., the Product Header surface).
   */
  containerId?: string;

  /**
   * When true and containerId is provided, overlay uses absolute positioning
   * with `inset-0` to cover the container exactly (not the whole viewport).
   * When false (or no containerId), overlay is full-screen (fixed inset-0).
   */
  coverContainer?: boolean;

  /** For centered variant (when not covering container), you can still control width */
  maxWidthClass?: string; // e.g., 'max-w-6xl'
  /** Visual style: 'centered' (default) or 'full' */
  variant?: 'centered' | 'full';

  /** NEW: Customize the header container (bg, padding, borders, etc.) */
  headerClassName?: string;
  /** NEW: Customize only the title text */
  titleClassName?: string;

  /** OPTIONAL: expose Save button & handler (kept simple; wire to form outside if needed) */
  showSaveButton?: boolean;
  onSave?: () => void;
  saveDisabled?: boolean;
  saveLabel?: string;
  closeLabel?: string;

  /** NEW: Size preset for the modal */
  sizePreset?: 'standard' | 'entity';
  /** NEW: Custom panel class name */
  panelClassName?: string; // NEW

  /**
   * When true, renders this modal with a "cascaded on top of another modal"
   * look: a lighter backdrop (so the modal underneath stays dimly visible),
   * the panel offset up/left, and a stronger drop shadow. Use this for modals
   * that are opened from within another already-open modal (e.g. "Modify"
   * from a tab inside the PHC/PC modal), so it visually reads as a stacked
   * window rather than a same-level replacement.
   */
  nested?: boolean;
};

type ModalSizePreset = 'standard' | 'entity';

const openModals: object[] = [];
const handledKeys = new WeakSet<KeyboardEvent>();

export default function Modal({
  open,
  onClose,
  title,
  children,
  containerId,
  coverContainer = false,
  maxWidthClass = 'max-w-6xl',
  variant = 'centered',

  headerClassName = '',
  titleClassName = '',

  showSaveButton = true,
  onSave,
  saveDisabled = false,
  saveLabel = 'Save',
  closeLabel = '✕',

  sizePreset = 'standard', // NEW
  panelClassName = '', // NEW
  nested = false,
}: ModalProps) {
  const containerEl =
    (containerId ? document.getElementById(containerId) : null) ||
    document.getElementById('modal-root') ||
    document.body;

  const panelRef = useRef<HTMLDivElement | null>(null);

  // Open modals, newest last, so Escape closes only the one on top.
  const stackId = useRef({});
  useEffect(() => {
    if (!open) return;
    const id = stackId.current;
    openModals.push(id);
    return () => {
      openModals.splice(openModals.indexOf(id), 1);
    };
  }, [open]);

  // Close on ESC
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      // handledKeys stops the modal underneath reacting to the same key press
      if (e.key !== 'Escape' || handledKeys.has(e) || openModals[openModals.length - 1] !== stackId.current) return;
      handledKeys.add(e);
      onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  // Focus panel on open
  useEffect(() => {
    if (open && panelRef.current) panelRef.current.focus();
  }, [open]);

  // Body scroll lock only when we are full-screen; if we cover a container,
  // we’ll let the outside continue scrolling if needed.
  useEffect(() => {
    if (!open || (containerId && coverContainer)) return;
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = overflow;
    };
  }, [open, containerId, coverContainer]);

  if (!open) return null;

  // Positioning: full-screen if no container cover is requested;
  // else we cover the container (absolute inset-0).
  const outerClass =
    containerId && coverContainer
      ? 'absolute inset-0 z-[999]' // within the container
      : 'fixed inset-0 z-[9999]';  // full viewport

  const isFull = variant === 'full';

  // Shared fixed baseline for PH + PC + future modals
  const SIZE_ENTITY =
    'w-[1160px] min-w-[1160px] h-[740px] min-h-[740px] max-w-[96vw] max-h-[92vh]';

  const sizeClass =
    sizePreset === 'entity'
      ? 'w-[96vw] max-w-[96vw] max-h-[92vh]'
      : `w-[96vw] ${maxWidthClass} max-h-[92vh]`;

  const content = (
    <div aria-modal="true" role="dialog" className={`${outerClass} flex items-center justify-center`}>
      <div
        className={`absolute inset-0 ${nested ? 'bg-black/20' : 'bg-black/40'}`}
        onClick={onClose}
        aria-hidden="true"
      />

      <div
        ref={panelRef}
        tabIndex={-1}
        className={
          isFull
            ? 'relative z-10 w-full h-full outline-none flex'
            : `relative z-10 outline-none ${sizeClass} ${nested ? '-translate-y-4 -translate-x-2' : ''} ${panelClassName}` // NEW
        }
      >
        <div
          className={
            isFull
              ? 'bg-white shadow-xl border flex-1 flex flex-col overflow-hidden'
              : nested
              ? 'bg-white rounded border border-black/10 flex flex-col h-full overflow-hidden shadow-[0_30px_60px_-15px_rgba(0,0,0,0.55)] ring-1 ring-black/10'
              : 'bg-white shadow-xl rounded border flex flex-col h-full overflow-hidden'
          }
        >
          <div
            className={
              // Default: indigo header like your screenshot; you can override via headerClassName.
              `px-4 py-3 border-b bg-indigo-950 text-white flex items-center justify-between ${headerClassName}`
            }
          >
            <div className="min-w-0 flex-1">
              {typeof title === 'string' ? (
                <div className={`font-header font-light text-lg truncate ${titleClassName}`}>{title || 'Detail'}</div>
              ) : (
                <div className="font-header font-light text-lg truncate">{title ?? 'Detail'}</div>
              )}
            </div>

            <div className="flex items-center gap-2 pl-3 shrink-0">
              {showSaveButton && (
                <button
                  className={`px-4 py-2 text-sm font-normal transition
                  border border-transparent rounded-sm
                  text-neutral-950
                  bg-white
                  hover:bg-neutral-200
                  focus:outline-none
                  aria-selected:bg-neutral-200
                  aria-selected:shadow-md
                  aria-selected:text-neutral-950
                  aria-selected:font-bold
                  focus:bg-neutral-300 disabled:cursor-not-allowed disabled:opacity-50`}
                  onClick={onSave ?? onClose /* fallback no-op to onClose if no handler */}
                  disabled={saveDisabled}
                  aria-label="Save"
                >
                  {saveLabel}
                </button>
              )}

              <button
                className="px-2 py-2 text-sm font-normal transition
                  border border-transparent rounded-sm
                  text-neutral-950
                  bg-white
                  hover:bg-neutral-200
                  focus:outline-none
                  aria-selected:bg-neutral-200
                  aria-selected:shadow-md
                  aria-selected:text-neutral-950
                  aria-selected:font-bold
                  focus:bg-neutral-300 disabled:cursor-not-allowed"
                onClick={onClose}
                aria-label="Close"
                title="Close"
              >
                {closeLabel}
              </button>
            </div>
          </div>

          <div className="pm-modal-scroll flex-1 min-h-0 overflow-auto">
            {children}
          </div>
        </div>
      </div>
    </div>
  );

  return ReactDOM.createPortal(content, containerEl);
}
