export interface Drag {
  x: number;
  y: number;
  dx: number;
  dy: number;
  down: boolean;
  /** True only on the frame the button went down. */
  pressed: boolean;
  released: boolean;
  moved: number;
}

/** Keyboard and pointer, polled once per frame. */
export class Input {
  readonly held = new Set<string>();
  readonly pointer: Drag = { x: 0, y: 0, dx: 0, dy: 0, down: false, pressed: false, released: false, moved: 0 };
  wheel = 0;
  private hits = new Set<string>();
  private pend = { dx: 0, dy: 0, pressed: false, released: false };
  enabled = true;

  constructor(target: HTMLElement) {
    addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement).matches?.('input, select, textarea')) return;
      const k = e.code;
      if (!e.repeat) this.hits.add(k);
      this.held.add(k);
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(k) && !(e.target as HTMLElement).closest?.('button')) e.preventDefault();
    });
    addEventListener('keyup', (e) => this.held.delete(e.code));
    addEventListener('blur', () => {
      this.held.clear();
      this.pointer.down = false;
    });
    target.addEventListener('pointerdown', (e) => {
      target.setPointerCapture(e.pointerId);
      (document.activeElement as HTMLElement | null)?.blur?.();
      this.pointer.x = e.clientX;
      this.pointer.y = e.clientY;
      this.pointer.down = true;
      this.pointer.moved = 0;
      this.pend.pressed = true;
    });
    target.addEventListener('pointermove', (e) => {
      this.pend.dx += e.clientX - this.pointer.x;
      this.pend.dy += e.clientY - this.pointer.y;
      this.pointer.x = e.clientX;
      this.pointer.y = e.clientY;
    });
    const up = () => {
      if (this.pointer.down) this.pend.released = true;
      this.pointer.down = false;
    };
    target.addEventListener('pointerup', up);
    target.addEventListener('pointercancel', up);
    target.addEventListener('contextmenu', (e) => e.preventDefault());
    target.addEventListener('wheel', (e) => { this.wheel += Math.sign(e.deltaY); e.preventDefault(); }, { passive: false });
  }

  begin() {
    const p = this.pointer;
    p.dx = this.pend.dx;
    p.dy = this.pend.dy;
    p.pressed = this.pend.pressed;
    p.released = this.pend.released;
    if (p.down) p.moved += Math.hypot(p.dx, p.dy);
    this.pend = { dx: 0, dy: 0, pressed: false, released: false };
  }
  end() {
    this.hits.clear();
    this.wheel = 0;
  }
  hit(...codes: string[]): boolean {
    return codes.some((c) => this.hits.has(c));
  }
  use(...codes: string[]): boolean {
    const h = this.hit(...codes);
    for (const c of codes) this.hits.delete(c);
    return h;
  }
  axis(): { x: number; y: number } {
    const h = this.held;
    const x = (h.has('KeyD') || h.has('ArrowRight') ? 1 : 0) - (h.has('KeyA') || h.has('ArrowLeft') ? 1 : 0);
    const y = (h.has('KeyW') || h.has('ArrowUp') ? 1 : 0) - (h.has('KeyS') || h.has('ArrowDown') ? 1 : 0);
    const l = Math.hypot(x, y) || 1;
    return { x: x / l, y: y / l };
  }
}
