export type Direction = 'left' | 'right' | 'up' | 'down';
export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Spatial navigation follows the rendered layout, including zoom and wrapping. */
export function nearest<T>(
  current: T,
  candidates: T[],
  direction: Direction,
  rectangle: (item: T) => Box,
): T | undefined {
  const origin = rectangle(current),
    x = origin.left + origin.width / 2,
    y = origin.top + origin.height / 2;
  let best: T | undefined,
    score = Infinity;
  for (const item of candidates) {
    if (item === current) continue;
    const rect = rectangle(item),
      dx = rect.left + rect.width / 2 - x,
      dy = rect.top + rect.height / 2 - y;
    const forward =
      direction === 'right' ? dx : direction === 'left' ? -dx : direction === 'down' ? dy : -dy;
    if (forward <= 4) continue;
    const cross = direction === 'left' || direction === 'right' ? Math.abs(dy) : Math.abs(dx);
    const candidate = forward + cross * 3 + Math.hypot(dx, dy) * 0.1;
    if (candidate < score) {
      best = item;
      score = candidate;
    }
  }
  return best;
}

const selector =
  'button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled),summary,[tabindex="0"]';
const editable = (item: Element | null) =>
  item instanceof HTMLInputElement ||
  item instanceof HTMLSelectElement ||
  item instanceof HTMLTextAreaElement ||
  item?.getAttribute('contenteditable') === 'true';
function activeDialog(): HTMLDialogElement | null {
  return (
    document.activeElement?.closest<HTMLDialogElement>('dialog[open]') ||
    [...document.querySelectorAll<HTMLDialogElement>('dialog[open]')].at(-1) ||
    null
  );
}
export function moveFocus(direction: Direction): void {
  const scope = activeDialog() || document;
  const candidates = [...scope.querySelectorAll<HTMLElement>(selector)].filter(
    (item) => item.getClientRects().length && !item.closest('[inert]'),
  );
  const active = document.activeElement as HTMLElement;
  const next = candidates.includes(active)
    ? nearest(active, candidates, direction, (item) => item.getBoundingClientRect())
    : candidates[0];
  next?.focus();
  next?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
}

// Share the navigation poll so the same button never goes to both consumers.
let capture: ((pads: (Gamepad | null)[]) => void) | undefined;
export function captureGamepad(listener: NonNullable<typeof capture>) {
  capture = listener;
  return () => {
    if (capture === listener) capture = undefined;
  };
}

export function installNavigation(back: () => void): () => void {
  let frame = 0,
    resumeOnRelease = false,
    lastMove = 0,
    held = '',
    lastSelect = false,
    lastBack = false;
  let editing: {
    field: HTMLSelectElement;
    option: HTMLOptionElement;
    hint: HTMLElement;
  } | null = null;
  function cancelEdit() {
    editing?.hint.remove();
    editing = null;
  }
  function showChoice() {
    if (editing)
      editing.hint.textContent = `${editing.option.label} · D-pad to choose · A to use · B to cancel`;
  }
  function startEdit(field: HTMLSelectElement) {
    const option =
      field.selectedOptions[0] ?? field.querySelector<HTMLOptionElement>('option:enabled');
    if (!option) return;
    const hint = document.createElement('small');
    hint.setAttribute('role', 'status');
    field.after(hint);
    editing = { field, option, hint };
    showChoice();
  }
  function moveChoice(direction: Direction) {
    if (!editing) return;
    const { field, option } = editing;
    const increment = direction === 'down' || direction === 'right' ? 1 : -1;
    for (
      let index = option.index + increment;
      index >= 0 && index < field.options.length;
      index += increment
    ) {
      const next = field.options[index]!;
      if (next.matches(':disabled')) continue;
      editing.option = next;
      showChoice();
      return;
    }
  }
  function acceptChoice() {
    if (!editing) return;
    const { field, option } = editing;
    cancelEdit();
    if (field.contains(option) && !option.matches(':disabled') && !option.selected) {
      field.selectedIndex = option.index;
      field.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }
  function key(event: KeyboardEvent): void {
    cancelEdit();
    if (event.altKey || event.ctrlKey || event.metaKey || editable(document.activeElement)) return;
    const directions: Record<string, Direction> = {
      ArrowLeft: 'left',
      ArrowRight: 'right',
      ArrowUp: 'up',
      ArrowDown: 'down',
    };
    const direction = directions[event.key];
    if (direction) {
      event.preventDefault();
      moveFocus(direction);
    } else if (event.key === 'Escape' && !document.querySelector('dialog[open]')) back();
  }
  function tick(now: number): void {
    if (!document.hidden) {
      let pads: (Gamepad | null)[] = [];
      try {
        pads = Array.from(navigator.getGamepads?.() || []);
      } catch {
        /* Keyboard and pointer remain available. */
      }
      const pad = pads.find((item) => item?.connected && item.mapping === 'standard');
      if (
        editing &&
        (capture ||
          !pad ||
          editing.field !== document.activeElement ||
          editing.field.disabled ||
          !editing.field.contains(editing.option))
      )
        cancelEdit();
      if (capture) {
        resumeOnRelease = true;
        if (!activeDialog()) capture(pads);
      } else if (resumeOnRelease) {
        // Canceling with the pointer while holding A or B must not click or go back.
        resumeOnRelease = pads.some(
          (item) =>
            item?.connected &&
            item.mapping === 'standard' &&
            (item.buttons.some((button) => button.pressed) ||
              item.axes.some((axis) => Math.abs(axis) > 0.65)),
        );
        lastSelect = lastBack = false;
        held = '';
      } else if (pad) {
        const pressed = (index: number) => pad.buttons[index]?.pressed || false;
        const x = pad.axes[0] || 0,
          y = pad.axes[1] || 0;
        const direction: Direction | '' =
          pressed(12) || y < -0.65
            ? 'up'
            : pressed(13) || y > 0.65
              ? 'down'
              : pressed(14) || x < -0.65
                ? 'left'
                : pressed(15) || x > 0.65
                  ? 'right'
                  : '';
        const select = pressed(0),
          goBack = pressed(1);
        if (goBack && !lastBack) {
          if (editing) cancelEdit();
          else {
            const dialog = activeDialog();
            if (dialog) dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
            else back();
          }
        } else if (select && !lastSelect) {
          const active = document.activeElement;
          if (editing) acceptChoice();
          else if (active instanceof HTMLSelectElement) startEdit(active);
          else if (active instanceof HTMLElement) active.click();
        } else if (
          !select &&
          !goBack &&
          direction &&
          (held !== direction || now - lastMove > 240)
        ) {
          if (editing) moveChoice(direction);
          else moveFocus(direction);
          lastMove = now;
        }
        if (select || goBack) lastMove = now;
        held = direction;
        lastSelect = select;
        lastBack = goBack;
      } else {
        lastSelect = false;
        lastBack = false;
        held = '';
      }
    }
    if (document.hidden) cancelEdit();
    frame = requestAnimationFrame(tick);
  }
  document.addEventListener('keydown', key);
  document.addEventListener('pointerdown', cancelEdit, true);
  frame = requestAnimationFrame(tick);
  return () => {
    document.removeEventListener('keydown', key);
    document.removeEventListener('pointerdown', cancelEdit, true);
    cancelEdit();
    cancelAnimationFrame(frame);
  };
}
