export function el(tag, attributes = {}, ...children) {
  const element = document.createElement(tag);
  for (const [key, value] of Object.entries(attributes)) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class') element.className = value;
    else if (key === 'dataset') Object.assign(element.dataset, value);
    else if (key === 'style' && typeof value === 'object') {for (const [property,setting] of Object.entries(value)) {if(property.startsWith('--'))element.style.setProperty(property,setting);else element.style[property]=setting;}}
    else if (key.startsWith('on') && typeof value === 'function') element.addEventListener(key.slice(2).toLowerCase(), value);
    else if (['value', 'checked', 'disabled', 'selected', 'hidden'].includes(key)) element[key] = value;
    else element.setAttribute(key, value === true ? '' : String(value));
  }
  for (const child of children.flat(Infinity)) if (child !== null && child !== undefined && child !== false) element.append(child instanceof Node ? child : document.createTextNode(String(child)));
  return element;
}

const paths = {
  play: ['M8 5 19 12 8 19Z'], stop: ['M6 6h12v12H6Z'], plus: ['M12 5v14M5 12h14'], minus: ['M5 12h14'],
  save: ['M5 3h12l4 4v14H3V3h2Z', 'M7 3v6h10V3M7 21v-8h10v8'], download: ['M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5'],
  upload: ['M12 16V4m-5 5 5-5 5 5M4 17v4h16v-4'], undo: ['M9 5 4 10l5 5M4 10h9a6 6 0 0 1 6 6v3'], redo: ['M15 5 20 10l-5 5M20 10H11a6 6 0 0 0-6 6v3'],
  search: ['M21 21l-5-5', 'M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0'], x: ['m6 6 12 12M6 18 18 6'],
  fit: ['M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5'], trash: ['M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7'],
  copy: ['M9 9h12v12H9Z', 'M15 9V3H3v12h6'], help: ['M9 8a3 3 0 1 1 5 2c-2 1-2 2-2 3M12 17h.01', 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0'],
  arrow: ['M5 12h14m-6-6 6 6-6 6'], chevron: ['m9 5 7 7-7 7'], shuffle: ['m3 5 14 14h4m-4-4 4 4-4 4M3 19l5-5M14 8l3-3h4m-4-4 4 4-4 4'],
  volume: ['M11 4 6 8H2v8h4l5 4ZM15 8a6 6 0 0 1 0 8M18 5a10 10 0 0 1 0 14'], folder: ['M3 6h7l2 3h9v11H3Z'],
  grid: ['M3 3h7v7H3ZM14 3h7v7h-7ZM3 14h7v7H3ZM14 14h7v7h-7Z'], cable: ['M7 3v5M5 3h4M4 8h6v4H4ZM7 12v3a4 4 0 0 0 8 0v-3M12 8h6v4h-6M15 8V3M13 3h4'],
  wave: ['M2 12h3l3-8 5 16 3-8h6'], clock: ['M12 6v6l4 2', 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0'],
  circle: ['M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0'], check: ['m4 12 5 5L20 6'], alert: ['M12 3 2 21h20ZM12 9v5M12 17h.01'],
  menu: ['M4 6h16M4 12h16M4 18h16'], more: ['M5 12h.01M12 12h.01M19 12h.01'], sliders: ['M4 7h16M4 17h16M8 3v8M16 13v8'],
  sparkle: ['m12 2 3 7 7 3-7 3-3 7-3-7-7-3 7-3Z'], link: ['M10 7 13 4a5 5 0 0 1 7 7l-3 3M14 17l-3 3a5 5 0 0 1-7-7l3-3M8 16l8-8'],
};
export function icon(name, size = 18) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  for (const [key, value] of Object.entries({viewBox:'0 0 24 24', width:size, height:size, fill:'none', stroke:'currentColor', 'stroke-width':1.65, 'stroke-linecap':'round', 'stroke-linejoin':'round', 'aria-hidden':'true'})) svg.setAttribute(key, value);
  for (const path of paths[name] || paths.circle) {
    const node = document.createElementNS('http://www.w3.org/2000/svg', 'path'); node.setAttribute('d', path); svg.append(node);
  }
  return svg;
}
export function button(label, action, {icon: iconName, className = '', title = label, ...attributes} = {}) {
  return el('button', {type:'button', class:className, title, 'aria-label':label, onClick: action, ...attributes}, iconName ? icon(iconName) : null, label && !className.includes('icon-only') ? el('span', {}, label) : null);
}
export function svgElement(tag, attributes = {}) {
  const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  return element;
}
