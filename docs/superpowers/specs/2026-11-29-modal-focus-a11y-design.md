# Modal Focus Management & Accessibility — Design

Date: 2026-11-29
Status: implemented (2026-11-29)

## Intent

Make every modal in the app accessible: focus moves into the dialog on open,
is trapped while open, restored to the trigger on close, and the dialog closes
on `Escape`. Currently only `WorkspaceExportModal` manages focus; the others
(`MasterSpecModal`, `NewProductionRecordModal`, `CpkImportPipelineModal`,
`RestoreBackupModal`, `GateSignOffView` modal, etc.) set `role="dialog"` but do
not trap or restore focus.

## Goals

- A single reusable `useModalA11y` hook (or `Modal` wrapper) used by all modals.
- On open: focus the first focusable element (or the dialog container).
- While open: Tab/Shift+Tab cycle within the dialog; `Escape` closes.
- On close: focus returns to the element that had focus before open.
- `aria-modal="true"`, `aria-labelledby` pointing at the title, and a
  labelled close button.
- Backdrop click closes (where already the case); keep existing behavior.

## Non-goals

- No change to modal content or business logic.
- No new dependency (no focus-trap library) — implement with a small hook.
- No full keyboard shortcut system beyond Esc.

## Approaches considered

1. **Reusable hook `useModalA11y({ open, onClose, containerRef })** (chosen).
   Each modal calls it; minimal changes to existing components; testable.
2. **Shared `<Modal>` wrapper component** that renders backdrop + dialog + close.
   Cleaner but requires rewriting every modal's JSX; larger blast radius.
3. **Global focus-trap via a context.** Over-engineered for the number of modals.

## Design

### Hook (`Part2_App.html` or a new shared module)

```
function useModalA11y({ open, onClose, initialFocusRef }) {
  const containerRef = useRef(null);
  const previousFocusRef = useRef(null);
  useEffect(() => {
    if (!open) return;
    previousFocusRef.current = document.activeElement;
    const container = containerRef.current;
    const focusables = () => container ? Array.from(container.querySelectorAll(
      'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])'
    )) : [];
    const toFocus = (initialFocusRef && initialFocusRef.current) || (focusables()[0]) || container;
    if (toFocus) toFocus.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose && onClose(); return; }
      if (e.key !== 'Tab') return;
      const items = focusables();
      if (items.length === 0) { e.preventDefault(); return; }
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      if (previousFocusRef.current && typeof previousFocusRef.current.focus === 'function') {
        previousFocusRef.current.focus();
      }
    };
  }, [open]);
  return containerRef;
}
```

### Adoption

Each modal:
- Add `const modalRef = useModalA11y({ open, onClose });`
- Attach `ref={modalRef}` to the dialog container.
- Add `aria-modal="true"`, `role="dialog"`, `aria-labelledby={titleId}`.
- Ensure a close button with `aria-label="Close"`.

Modals to update: `MasterSpecModal`, `NewProductionRecordModal`,
`CpkImportPipelineModal`, `RestoreBackupModal`, `WorkspaceExportModal`
(already has focus — keep), `GateSignOffView` modal, `StateHistoryPanel` modal,
`NewCostItemModal`, `NewFeedbackModal`, `ConfirmDialog`.

### Verification

- Manual: Tab cycles within dialog; Esc closes; focus returns to trigger.
- Screen reader: dialog announced with title.
- No regression in existing modal open/close flows.

## Approval

Awaiting human approval before implementation.