// The only way this app makes markup. Text always goes in as text, so a record
// can't inject HTML. There is no innerHTML anywhere, and the CSP enforces that.
const SVG = 'http://www.w3.org/2000/svg';

export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'left' || k === 'width' || k === 'bottom' || k === 'height') el.style[k] = v;
    else if (k === 'value' || k === 'checked' || k === 'selected' || k === 'disabled') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(9).filter(x => x !== null && x !== undefined && x !== false && x !== ''));
  return el;
}

const PATHS = {
  overview: 'M4 18h16M7 18v-5M12 18V6M17 18v-8', life: 'M4 7h16M4 12h16M4 17h10', plus: 'M12 5v14M5 12h14', timeline: 'M7 4v16M7 7h.01M11 7h9M11 12h6M11 17h9', insights: 'M4 7h15M4 12h10M4 17h6',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM16 16l4 4', eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12ZM12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z',
  eyeoff: 'M4 4l16 16M9.5 6a9 9 0 0 1 2.500-.4c6 0 9.500 6.400 9.500 6.400a16 16 0 0 1-3 3.700M6 7.800A16 16 0 0 0 2.500 12S6 18.500 12 18.500a9 9 0 0 0 4-1', gear: 'M4 8h9M17 8h3M4 16h3M11 16h9M15 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM9 18a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z',
  lock: 'M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3', back: 'M14.500 5l-7 7 7 7', next: 'M9.500 6l6 6-6 6', pin: 'M9 4h6l-1 6 3 3H7l3-3zM12 13v7', check: 'M5 12.500l4.500 4.500L19 7.500', x: 'M6 6l12 12M18 6L6 18', up: 'M12 19V6M6 11l6-6 6 6',
  clock: 'M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16ZM12 8v4.500l3 1.500', alert: 'M12 4.500l8.500 15h-17zM12 10v4M12 16.700v.1',
  home: 'M4 11l8-6.500 8 6.500M6 9.800V19h12V9.800M10 19v-5h4v5', bolt: 'M13 3.500L6 13.500h5l-1 7 7-10h-5z', car: 'M4 16v-3.500l2-5.500h12l2 5.500V16zM4 12.500h16M6 16v2.500M18 16v2.500', umbrella: 'M4 12a8 8 0 0 1 16 0zM12 12v6a2 2 0 0 1-4 0M12 4V2.800',
  coins: 'M12 9c4 0 7-1 7-2.500S16 4 12 4 5 5 5 6.500 8 9 12 9ZM5 6.500v5.500C5 13.500 8 14.500 12 14.500s7-1 7-2.500V6.500M5 12v5.500C5 19 8 20 12 20s7-1 7-2.500V12', chart: 'M4 18l5-6 4 3 7-9M15.500 6H20v4.500', case: 'M4 8h16v11H4zM9 8V5h6v3M4 13h16',
  wifi: 'M3 9.500a13 13 0 0 1 18 0M6 13a8.500 8.500 0 0 1 12 0M9 16.300a4 4 0 0 1 6 0M12 19.200v.1', repeat: 'M5 11V9.500A2.500 2.500 0 0 1 7.500 7H19M16 4l3 3-3 3M19 13v1.500a2.500 2.500 0 0 1-2.500 2.500H5M8 20l-3-3 3-3', gift: 'M4 9h16v4H4zM5.500 13v7h13v-7M12 9v11M12 9c-5 0-5-4.500-2.500-4.500S12 9 12 9ZM12 9c5 0 5-4.500 2.500-4.500S12 9 12 9Z',
  globe: 'M12 20.500a8.500 8.500 0 1 0 0-17 8.500 8.500 0 0 0 0 17ZM3.500 12h17M12 3.500c5 5 5 12 0 17M12 3.500c-5 5-5 12 0 17', plane: 'M20.500 4L3.500 11l6 2.500L12 20zM20.500 4l-11 9.500', box: 'M4 8l8-4 8 4v8.500l-8 4-8-4zM4 8l8 4 8-4M12 12v8.500', doc: 'M6 3.500h8l4 4v13H6zM9 12h6M9 16h6', note: 'M5 4.500h14v10l-5 5H5zM14 19.500v-5h5', calendar: 'M4.500 6h15v14h-15zM4.500 10h15M8.500 3.500V7M15.500 3.500V7',
};
export function icon(name, cls = 'i') {
  const s = document.createElementNS(SVG, 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', cls); s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(SVG, 'path'); p.setAttribute('d', PATHS[name] || PATHS.note); s.append(p);
  return s;
}
export function logo() {
  const s = document.createElementNS(SVG, 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'logo'); s.setAttribute('aria-hidden', 'true');
  for (const d of ['M2 18.500h20', 'M6 18.500v-4', 'M11 18.500v-9', 'M16 18.500v-6']) { const p = document.createElementNS(SVG, 'path'); p.setAttribute('d', d); s.append(p); }
  const c = document.createElementNS(SVG, 'circle'); c.setAttribute('cx', 11); c.setAttribute('cy', 5.5); c.setAttribute('r', 2.2); s.append(c);
  return s;
}
export const iconBtn = (name, label, onclick, extra = {}) => h('button', { class: 'ib', type: 'button', 'aria-label': label, title: label, onclick, ...extra }, icon(name));
