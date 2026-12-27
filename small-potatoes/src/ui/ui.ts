import './style.css';
import { BLESSINGS, DISHES, HERBS, isTuber, nameOf, TUBERS, tuber, type Dish } from '../content';
import { type GameState, pantry, type Quality, type Settings } from '../game/state';
import type * as THREE from 'three';

type Child = Node | string | null | undefined | false;
export function h(tag: string, cls = '', ...kids: Child[]): HTMLElement {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  for (const k of kids) if (k) e.append(k);
  return e;
}
export function button(cls: string, label: string, act: () => void, key?: string): HTMLButtonElement {
  const b = h('button', `on ${cls}`, label) as HTMLButtonElement;
  b.type = 'button';
  if (key) b.append(h('kbd', '', key));
  b.onclick = (e) => {
    e.stopPropagation();
    b.blur();
    act();
  };
  return b;
}
const html = (s: string) => {
  const t = document.createElement('template');
  t.innerHTML = s;
  return t.content.firstElementChild as HTMLElement;
};

export interface JournalGuest {
  id: string;
  name: string;
  kind: string;
  intro: string;
  story: string[];
}
export interface CookPick {
  parts: string[];
}
export const levelNames = ['the warm first terrace', 'the second terrace', 'the third terrace', 'the kitchen terrace', 'the fifth terrace', 'the high sixth terrace', 'the top beds', 'the summit'];

export class UI {
  readonly root: HTMLElement;
  icons = new Map<string, string>();
  onKeyAct: (() => void) | null = null;
  private hud = h('div', 'hud hide');
  private dial = h('div', 'dial');
  private dialText = h('div');
  private sunMark: SVGCircleElement;
  private basket = h('div', 'basket');
  private promptEl = h('button', 'prompt on hide');
  private toasts = h('div', 'toasts');
  private toolEl = h('div', 'tool hide');
  private layer = h('div');
  private loadEl = h('div', 'load', 'Lighting the stove…');
  private fpsEl = h('div', 'fps hide');
  private basketKey = '';
  private dialKey = '';
  private toolKey = '';
  /** Number of open blocking panels. */
  modal: HTMLElement | null = null;
  openJournal: () => void = () => {};
  openSettings: () => void = () => {};

  constructor(root: HTMLElement) {
    this.root = root;
    const svg = html(`<svg viewBox="0 0 66 40"><path d="M4 34 A29 29 0 0 1 62 34" fill="none" stroke="#f6ead0" stroke-width="2.4" stroke-linecap="round" stroke-dasharray="1 5.4"/><path d="M1 37 L18 30 L27 34 L41 26 L65 37" fill="none" stroke="#f6ead0" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/><circle r="6.5" fill="#ffc34d"/></svg>`);
    this.sunMark = svg.querySelector('circle')!;
    this.dial.append(svg, this.dialText);
    const corner = h('div', 'corner', button('', 'Journal', () => this.openJournal(), 'J'), button('', 'Settings', () => this.openSettings(), 'Esc'));
    this.hud.append(this.dial, corner, this.basket);
    this.promptEl.onclick = () => this.onKeyAct?.();
    root.append(this.hud, this.promptEl, this.toolEl, this.toasts, this.layer, this.fpsEl, this.loadEl);
  }

  loaded() {
    this.loadEl.classList.add('hide');
  }
  showHud(v: boolean) {
    this.hud.classList.toggle('hide', !v);
  }
  setTime(day: number, hour: number, phase: string) {
    const label = hour < 5 ? 'Deep night' : hour < 7.4 ? 'First light' : hour < 11 ? 'Morning' : hour < 14 ? 'Midday' : hour < 16.4 ? 'Afternoon' : hour < 18 ? 'Golden hour' : hour < 19.3 ? 'Dusk' : hour < 22 ? 'Lantern hours' : 'Late, and in no hurry';
    const night = hour > 18.6 || hour < 5.6;
    const t = night ? (((hour + 24 - 18.6) % 24) / 11) : (hour - 5.6) / 13;
    const a = Math.PI * (1 - Math.min(1, Math.max(0, t)));
    this.sunMark.setAttribute('cx', (33 + Math.cos(a) * 29).toFixed(1));
    this.sunMark.setAttribute('cy', (34 - Math.sin(a) * 29).toFixed(1));
    const k = `${day}${label}${night}`;
    if (k === this.dialKey) return;
    this.dialKey = k;
    this.sunMark.setAttribute('fill', night ? '#dfe4ff' : '#ffc34d');
    this.dialText.replaceChildren(h('b', '', `Day ${day}`), h('span', '', label));
    void phase;
  }
  setBasket(s: GameState) {
    const k = JSON.stringify(s.basket);
    if (k === this.basketKey) return;
    this.basketKey = k;
    this.basket.replaceChildren(
      ...Object.entries(s.basket).map(([id, n]) => {
        const e = h('div', 'it');
        const img = document.createElement('img');
        img.src = this.icons.get(id) ?? '';
        img.alt = nameOf(id);
        e.title = nameOf(id);
        e.append(img, h('i', '', `×${n}`));
        return e;
      }),
    );
  }

  prompt(p: { label: string; sub?: string; passive?: boolean; key?: string } | null, at?: THREE.Vector3, cam?: THREE.Camera) {
    if (!p || !at || !cam) {
      this.promptEl.classList.add('hide');
      return;
    }
    const v = at.clone().project(cam);
    if (v.z > 1) {
      this.promptEl.classList.add('hide');
      return;
    }
    const key = `${p.label}|${p.sub ?? ''}|${p.passive}`;
    if (this.promptEl.dataset.k !== key) {
      this.promptEl.dataset.k = key;
      this.promptEl.replaceChildren(h('kbd', '', p.key ?? 'E'), h('span', '', p.label, p.sub ? h('small', '', `  ${p.sub}`) : null));
      this.promptEl.classList.toggle('passive', !!p.passive);
    }
    const w = innerWidth;
    const hh = innerHeight;
    const bw = this.promptEl.offsetWidth;
    const x = Math.min(w - bw - 16, Math.max(16, (v.x * 0.5 + 0.5) * w - bw / 2));
    const y = Math.min(hh - 110, Math.max(90, (-v.y * 0.5 + 0.5) * hh - 46));
    this.promptEl.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    this.promptEl.classList.remove('hide');
  }

  toast(text: string, seconds = 4.5) {
    if ([...this.toasts.children].some((c) => c.textContent === text)) return;
    const e = h('div', 'toast', text);
    this.toasts.append(e);
    while (this.toasts.children.length > 3) this.toasts.firstElementChild!.remove();
    setTimeout(() => {
      e.style.opacity = '0';
      setTimeout(() => e.remove(), 650);
    }, seconds * 1000);
  }

  tool(t: { title: string; hint: string; progress?: number } | null) {
    if (!t) {
      this.toolEl.classList.add('hide');
      this.toolKey = '';
      return;
    }
    const k = `${t.title}|${t.hint}|${t.progress === undefined}`;
    if (k !== this.toolKey) {
      this.toolKey = k;
      this.toolEl.replaceChildren(h('div', 't', t.title), h('div', 'h', t.hint), ...(t.progress === undefined ? [] : [h('div', 'bar', h('i'))]));
    }
    const bar = this.toolEl.querySelector<HTMLElement>('.bar i');
    if (bar) bar.style.width = `${Math.round(Math.min(1, t.progress ?? 0) * 100)}%`;
    this.toolEl.classList.remove('hide');
  }

  private show(e: HTMLElement): HTMLElement {
    this.close();
    this.modal = e;
    this.layer.replaceChildren(e);
    return e;
  }
  close() {
    this.modal = null;
    this.layer.replaceChildren();
  }

  card(o: { flag?: string; title: string; mean: string; note: string; taste?: string; chips: string[]; cta: string }, done: () => void) {
    const go = () => {
      this.close();
      done();
    };
    this.show(
      h('div', 'panel card on', h('div', 'in', o.flag ? h('div', 'new', o.flag) : null, h('h2', '', o.title), h('div', 'mean', o.mean), h('p', '', o.note), o.taste ? h('p', '', o.taste) : null, h('div', 'chips', ...o.chips.map((c) => h('span', '', c))), h('p'), button('btn', o.cta, go, 'E'))),
    );
    this.onKeyAct = go;
  }

  /** Several short remarks in a row, then the options. */
  say(who: string, lines: string[], opts: { label: string; act: () => void; alt?: boolean }[], i = 0) {
    if (i >= lines.length - 1) return this.talk(who, lines[i] ?? '', opts);
    this.talk(who, lines[i]!, [{ label: 'Go on', act: () => this.say(who, lines, opts, i + 1) }]);
  }

  talk(who: string, text: string, opts: { label: string; act: () => void; alt?: boolean }[]) {
    const say = h('div', 'say');
    const box = this.show(h('div', 'panel talk on', h('div', 'in', h('div', 'who', who), say, h('div', 'row', ...opts.map((o, i) => button(o.alt ? 'btn alt' : 'btn', o.label, o.act, i === 0 ? 'E' : undefined))))));
    const words = text.split(/(\s+)/);
    let i = 0;
    const tick = () => {
      if (!box.isConnected) return;
      say.textContent += words[i++] ?? '';
      if (i < words.length) setTimeout(tick, 24);
    };
    tick();
    this.onKeyAct = () => {
      if (i < words.length) {
        say.textContent = text;
        i = words.length;
      } else opts[0]?.act();
    };
  }

  private itemButton(id: string, n: number, sel: boolean, star: boolean, act: () => void): HTMLElement {
    const b = button(`item${sel ? ' sel' : ''}`, '', act);
    const img = document.createElement('img');
    img.src = this.icons.get(id) ?? '';
    img.alt = '';
    b.append(img, h('span', '', nameOf(id)), h('i', '', `${n}`));
    if (star) b.append(h('em'));
    return b;
  }

  seeds(s: GameState, level: number, pickFn: (id: string) => void, cancel: () => void) {
    const list = pantry(s).filter(([id]) => isTuber(id));
    const fits = (id: string) => {
      const t = tuber(id)!;
      return level >= t.home[0] && level <= t.home[1];
    };
    const first = list.find(([id]) => fits(id)) ?? list[0];
    this.show(
      h('div', 'panel sheet on', h('div', 'in',
        h('div', 'top', h('h2', '', 'Plant a seed potato'), h('div', 'note', `This is ${levelNames[level]}. A teal dot marks what loves it here; the rest will still grow.`)),
        h('div', 'items', ...list.map(([id, n]) => this.itemButton(id, n, first?.[0] === id, fits(id), () => pickFn(id)))),
        h('div', 'foot', button('btn alt', 'Not now', cancel, 'Esc'), first ? button('btn', `Plant ${nameOf(first[0])}`, () => pickFn(first[0]), 'E') : null))),
    );
    this.onKeyAct = () => (first ? pickFn(first[0]) : cancel());
  }

  cookSheet(s: GameState, chosen: string[], match: (parts: string[]) => { name: string; blurb: string; dish: Dish | null } | null, wants: { who: string; dishes: string[]; text: string } | null, on: { change: (parts: string[]) => void; go: () => void; cancel: () => void }) {
    const stock = pantry(s);
    const m = match(chosen);
    const count = (id: string) => (stock.find(([k]) => k === id)?.[1] ?? 0) - chosen.filter((c) => c === id).length;
    const toggle = (id: string) => {
      if (chosen.includes(id)) on.change(chosen.filter((c) => c !== id));
      else if (chosen.length < 3) on.change([...chosen, id]);
    };
    const fill = (d: Dish): string[] | null => {
      const out: string[] = [];
      for (const w of d.wants) {
        const id = w.find((x) => x !== '*' && !out.includes(x) && count(x) >= 0 && stock.some(([k]) => k === x)) ?? (w.includes('*') ? stock.find(([k]) => isTuber(k) && !out.includes(k))?.[0] : undefined);
        if (!id) return null;
        out.push(id);
      }
      return out;
    };
    const ideas = DISHES.map((d) => ({ d, parts: fill(d), want: wants?.dishes.includes(d.id) ?? false })).sort((a, b) => Number(b.want) - Number(a.want) || Number(!!b.parts) - Number(!!a.parts));
    const box = h('div', 'panel sheet on', h('div', 'in',
      h('div', 'top', h('h2', '', 'What shall we cook?'), h('div', 'note', wants ? `${wants.who}: “${wants.text}”` : 'Pick up to three things. Anything you make will be edible.')),
      h('div', 'cols',
        h('div', 'items', ...(stock.length ? stock.map(([id, n]) => this.itemButton(id, n, chosen.includes(id), false, () => toggle(id))) : [h('div', 'note', 'The larder is bare. The terraces are not.')])),
        h('div', 'ideas', ...ideas.map(({ d, parts, want }) => {
          const b = button(`idea${want ? ' want' : ''}`, d.name, () => parts && on.change(parts));
          b.append(h('small', '', parts ? d.blurb : `Needs ${d.wants.map((w) => (w.includes('*') ? 'any tuber' : nameOf(w[0]!))).join(' + ')}`));
          b.disabled = !parts;
          return b;
        }))),
      h('div', 'foot', h('span', '', m ? h('b', '', m.name) : 'Choose something to begin.', m ? `  ${m.blurb}` : ''), button('btn alt', 'Leave', on.cancel, 'Esc'), (() => {
        const b = button('btn', 'Start cooking', on.go, 'E');
        b.disabled = !m;
        return b;
      })())));
    const top = this.modal?.querySelector('.items')?.scrollTop ?? 0;
    const top2 = this.modal?.querySelector('.ideas')?.scrollTop ?? 0;
    if (this.modal?.classList.contains('sheet')) box.style.animation = 'none';
    this.show(box);
    box.querySelector('.items')!.scrollTop = top;
    box.querySelector('.ideas')!.scrollTop = top2;
    this.onKeyAct = () => m && on.go();
  }

  journal(s: GameState, guests: JournalGuest[], done: () => void, tab = 'Potatoes') {
    const page = h('div', 'page');
    const pic = (id: string) => {
      const i = document.createElement('img');
      i.src = this.icons.get(id) ?? '';
      i.alt = '';
      return i;
    };
    const entry = (known: boolean, img: HTMLElement, name: string, sub: string, text: string, hidden: string) => h('div', `entry${known ? '' : ' unk'}`, img, h('div', '', h('b', '', known ? name : 'Not found yet'), h('small', '', known ? sub : ''), h('p', '', known ? text : hidden)));
    const dot = (c: string) => {
      const d = h('div', 'dot');
      d.style.background = `radial-gradient(circle at 40% 35%, #fff6, transparent 40%), radial-gradient(circle, ${c} 55%, #8d5a36 57%, #8d5a36 66%, transparent 68%)`;
      return d;
    };
    if (tab === 'Potatoes') {
      page.append(h('div', 'grid', ...TUBERS.map((t) => entry(s.found.includes(t.id), pic(t.id), t.name, t.meaning, `${t.note} ${t.taste}`, `Something grows on ${levelNames[t.home[0]]}.`)), ...HERBS.map((t) => entry(s.found.includes(t.id), pic(t.id), t.name, 'herb', t.note, 'A herb, by the kitchen.'))));
    } else if (tab === 'Dishes') {
      page.append(h('div', 'grid', ...DISHES.map((d) => entry(s.dishes.includes(d.id), dot(d.look.sauce), d.name, d.tags.filter((x) => x !== 'tea').slice(0, 3).join(', '), d.blurb, `Try ${d.wants.map((w) => (w.includes('*') ? 'any tuber' : w.slice(0, 2).map((x) => (s.found.includes(x) ? nameOf(x) : 'something new')).join(' or '))).join(' with ')}.`))));
    } else if (tab === 'Guests') {
      page.append(h('div', 'grid', ...guests.map((g) => {
        const n = s.met[g.id] ?? 0;
        return entry(n > 0, dot(g.kind === 'spirit' ? '#6d78c9' : '#c98a4a'), g.name, `${g.kind}, ${n} visit${n === 1 ? '' : 's'}`, g.story.length ? g.story.slice(0, n).join(' ') : g.intro, 'Someone out in the fog.');
      })));
    } else {
      page.append(h('div', 'grid', ...Object.entries(BLESSINGS).map(([id, b]) => entry(s.blessingsSeen.includes(id), dot('#e2b04c'), b.name, s.active.some((a) => a.replace('~', '') === id) ? 'with you today' : '', b.dawn, 'A kindness you have not been paid yet.'))));
    }
    const box = h('div', 'veil on', h('div', 'panel book', h('header', '', h('h2', '', 'Journal'), ...['Potatoes', 'Dishes', 'Guests', 'Blessings'].map((t) => button(`tab${t === tab ? ' sel' : ''}`, t, () => this.journal(s, guests, done, t))), button('btn alt', 'Close', done, 'J')), page));
    this.show(box);
    this.onKeyAct = done;
  }

  settings(v: Settings, on: { volume: (n: number) => void; quality: (q: Quality) => void; done: () => void; reset: () => void }) {
    const range = document.createElement('input');
    range.type = 'range';
    range.min = '0';
    range.max = '100';
    range.value = String(Math.round(v.volume * 100));
    range.id = 'vol';
    range.oninput = () => on.volume(Number(range.value) / 100);
    const lab = h('label', '', 'Volume') as HTMLLabelElement;
    lab.htmlFor = 'vol';
    const seg = h('div', 'seg');
    const draw = (q: Quality) => seg.replaceChildren(...(['auto', 'low', 'medium', 'high'] as const).map((k) => button(k === q ? 'sel' : '', k[0]!.toUpperCase() + k.slice(1), () => { on.quality(k); draw(k); })));
    draw(v.quality);
    let armed = false;
    const reset = button('btn alt', 'Start over', () => {
      if (armed) return on.reset();
      armed = true;
      reset.textContent = 'Really erase the farm?';
    });
    const key = (k: string, t: string) => [h('div', '', ...k.split(' ').map((x) => h('kbd', '', x))), h('div', '', t)];
    const box = h('div', 'veil on', h('div', 'panel opts', h('div', 'in', h('h2', '', 'Settings'), lab, range, h('label', '', 'Graphics'), seg, h('p', 'fine', 'Auto adjusts sharpness to keep things smooth.'), h('div', 'keys', ...key('W A S D', 'Walk (or arrow keys)'), ...key('Shift', 'Hurry, if you must'), ...key('E', 'Touch, pick, continue'), ...key('Drag', 'Look around; scroll to zoom'), ...key('J', 'Journal')), h('div', 'row', reset, button('btn', 'Back', on.done, 'Esc')))));
    this.show(box);
    this.onKeyAct = null;
  }

  title(has: boolean, on: { start: () => void; fresh: () => void; settings: () => void }) {
    let armed = false;
    const over = button('btn alt', 'New farm', () => {
      if (armed) return on.fresh();
      armed = true;
      over.textContent = 'Erase the old one?';
    });
    const e = h('div', 'title on', h('h1', '', 'Small', document.createElement('br'), 'Potatoes'), h('div', 'sub', 'Cloud Kitchen'), h('div', 'rule'), h('div', 'go', button('btn', has ? 'Back to the ridge' : 'Begin the morning', on.start, 'E'), has && over, button('btn alt', 'Settings', on.settings)), h('div', 'fine', 'Nothing here is in a hurry. Sound is lovely with headphones.'));
    this.show(e);
    this.onKeyAct = on.start;
  }

  dawn(title: string, lines: string[], seconds = 8) {
    const e = h('div', 'dawn', h('b', '', title), ...lines.map((l) => h('p', '', l)));
    this.root.append(e);
    setTimeout(() => (e.style.opacity = '0'), seconds * 1000);
    setTimeout(() => e.remove(), seconds * 1000 + 1100);
  }

  fps(text: string | null) {
    this.fpsEl.classList.toggle('hide', text === null);
    if (text !== null) this.fpsEl.textContent = text;
  }
}
