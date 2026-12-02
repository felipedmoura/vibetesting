/**
 * Script injected in every frame of the recorded page. It is plain JavaScript in
 * a string (not a transpiled function) so the bundler cannot inject helpers that
 * do not exist in the page. Rules: passive capture-phase listeners only, no DOM
 * mutation except a short-lived per-event marker attribute, never send password values.
 *
 * Each event is reported through the `__vt_capture` binding with locator
 * candidates ordered role > label > text > testId > css. The engine verifies the
 * candidates against the real page (unique and pointing at the marked element).
 *
 * Do not use backticks or dollar-brace sequences inside this string.
 */
export const BINDING_NAME = '__vt_capture';
export const MARKER_ATTRIBUTE_PREFIX = 'data-vt-rec-';

/** CSS selector for the element marked with this event's token. */
export function markerSelector(token: string): string {
  return `[${MARKER_ATTRIBUTE_PREFIX}${token}]`;
}

export const captureScript = String.raw`(() => {
  if (window.__vtRecorderInstalled) return;
  Object.defineProperty(window, '__vtRecorderInstalled', { value: true });

  const BINDING = '__vt_capture';
  const MARKER_PREFIX = 'data-vt-rec-';

  const send = (payload) => {
    const binding = window[BINDING];
    return typeof binding === 'function' ? binding(payload) : Promise.resolve();
  };

  const clean = (text) => (text || '').replace(/\s+/g, ' ').trim();
  const textOf = (el) => clean(el.innerText !== undefined ? el.innerText : el.textContent);

  const INPUT_ROLES = {
    button: 'button', submit: 'button', reset: 'button', image: 'button',
    checkbox: 'checkbox', radio: 'radio', range: 'slider', number: 'spinbutton',
    search: 'searchbox', text: 'textbox', email: 'textbox', tel: 'textbox', url: 'textbox'
  };

  const roleOf = (el) => {
    const explicit = el.getAttribute('role');
    if (explicit) return explicit.split(/\s+/)[0];
    const tag = el.tagName.toLowerCase();
    if (tag === 'button') return 'button';
    if (tag === 'a') return el.hasAttribute('href') ? 'link' : null;
    if (tag === 'select') return el.multiple || el.size > 1 ? 'listbox' : 'combobox';
    if (tag === 'textarea') return 'textbox';
    if (tag === 'img') return el.getAttribute('alt') === '' ? null : 'img';
    if (/^h[1-6]$/.test(tag)) return 'heading';
    if (tag === 'option') return 'option';
    if (tag === 'input') {
      const type = (el.getAttribute('type') || 'text').toLowerCase();
      return INPUT_ROLES[type] || null;
    }
    return null;
  };

  const labelText = (el) => {
    if (!el.labels || el.labels.length === 0) return '';
    return clean(Array.prototype.map.call(el.labels, textOf).join(' '));
  };

  const nameOf = (el) => {
    const by = el.getAttribute('aria-labelledby');
    if (by) {
      const joined = clean(by.split(/\s+/).map((id) => {
        const ref = document.getElementById(id);
        return ref ? textOf(ref) : '';
      }).join(' '));
      if (joined) return joined;
    }
    const aria = clean(el.getAttribute('aria-label'));
    if (aria) return aria;
    const tag = el.tagName.toLowerCase();
    const label = labelText(el);
    if (label) return label;
    if (tag === 'input') {
      const type = (el.getAttribute('type') || 'text').toLowerCase();
      if (type === 'button' || type === 'submit' || type === 'reset') {
        return clean(el.value) || (type === 'submit' ? 'Submit' : type === 'reset' ? 'Reset' : '');
      }
      if (type === 'image') return clean(el.getAttribute('alt'));
    }
    if (tag === 'img') return clean(el.getAttribute('alt'));
    if (tag === 'button' || tag === 'a' || /^h[1-6]$/.test(tag) || tag === 'option' ||
        ['button', 'link', 'menuitem', 'tab', 'checkbox', 'radio', 'heading'].indexOf(el.getAttribute('role')) >= 0) {
      const text = textOf(el);
      if (text) return text;
    }
    return clean(el.getAttribute('title')) || clean(el.getAttribute('placeholder'));
  };

  const cssEscape = (value) => (window.CSS && CSS.escape ? CSS.escape(value) : value.replace(/[^\w-]/g, '\\$&'));

  const cssPath = (el) => {
    if (el.id) {
      const byId = '#' + cssEscape(el.id);
      if (document.querySelectorAll(byId).length === 1) return byId;
    }
    const tag = el.tagName.toLowerCase();
    const nameAttr = el.getAttribute('name');
    if (nameAttr) {
      const byName = tag + '[name="' + nameAttr.replace(/"/g, '\\"') + '"]';
      if (document.querySelectorAll(byName).length === 1) return byName;
    }
    const parts = [];
    let node = el;
    while (node && node.nodeType === 1 && node !== document.documentElement) {
      const nodeTag = node.tagName.toLowerCase();
      let part = nodeTag;
      if (node.id) {
        part = '#' + cssEscape(node.id);
        parts.unshift(part);
        break;
      }
      const parent = node.parentElement;
      if (parent) {
        const same = Array.prototype.filter.call(parent.children, (child) => child.tagName === node.tagName);
        if (same.length > 1) part += ':nth-of-type(' + (same.indexOf(node) + 1) + ')';
      }
      parts.unshift(part);
      const selector = parts.join(' > ');
      if (document.querySelectorAll(selector).length === 1) return selector;
      node = parent;
    }
    return parts.join(' > ');
  };

  const countMatches = (c) => {
    try {
      if (c.strategy === 'css') return document.querySelectorAll(c.value).length;
      if (c.strategy === 'testId') {
        return document.querySelectorAll('[data-testid="' + c.value.replace(/"/g, '\\"') + '"]').length;
      }
      const all = document.querySelectorAll('*');
      let count = 0;
      for (let i = 0; i < all.length; i++) {
        const el = all[i];
        if (c.strategy === 'role') {
          if (roleOf(el) === c.value && (c.name === undefined || nameOf(el) === c.name)) count++;
        } else if (c.strategy === 'label') {
          if (labelText(el) === c.value || clean(el.getAttribute('aria-label')) === c.value) count++;
        } else if (c.strategy === 'text') {
          if (textOf(el) !== c.value) continue;
          const childMatches = Array.prototype.some.call(el.children, (child) => textOf(child) === c.value);
          if (!childMatches) count++;
        }
      }
      return count;
    } catch (error) {
      return 0;
    }
  };

  /**
   * Candidates in priority order. Each carries a uniqueness flag computed now, because
   * a click that navigates destroys the page before the engine can verify it live.
   */
  const candidatesFor = (el) => {
    const list = [];
    const role = roleOf(el);
    const name = nameOf(el);
    if (role && name && name.length <= 200) list.push({ strategy: 'role', value: role, name: name });
    const label = labelText(el);
    if (label && label.length <= 200) list.push({ strategy: 'label', value: label });
    const tag = el.tagName.toLowerCase();
    if (['input', 'textarea', 'select'].indexOf(tag) < 0) {
      const text = textOf(el);
      if (text && text.length <= 80) list.push({ strategy: 'text', value: text });
    }
    const testId = el.getAttribute('data-testid');
    if (testId) list.push({ strategy: 'testId', value: testId });
    list.push({ strategy: 'css', value: cssPath(el) });
    const seen = {};
    return list.filter((c) => {
      const key = c.strategy + '|' + c.value + '|' + (c.name || '');
      if (seen[key]) return false;
      seen[key] = true;
      return true;
    }).slice(0, 8).map((locator) => ({ locator: locator, unique: countMatches(locator) === 1 }));
  };

  const token = () => 'vt' + Math.random().toString(36).slice(2, 12);

  /** Marks the element, reports the event and always removes the marker. */
  const emit = async (el, payload) => {
    const mark = token();
    try {
      // One attribute per event: overlapping events on the same element must not clash.
      el.setAttribute(MARKER_PREFIX + mark, '');
      const full = Object.assign({}, payload, { token: mark, candidates: candidatesFor(el) });
      await send(full);
    } catch (error) {
      /* the page may be unloading */
    } finally {
      try { el.removeAttribute(MARKER_PREFIX + mark); } catch (error) { /* detached */ }
    }
  };

  const TEXT_TYPES = ['text', 'search', 'email', 'tel', 'url', 'password', 'number', 'date', 'time',
    'datetime-local', 'month', 'week'];
  const isFillable = (el) => {
    if (!el || !el.tagName) return false;
    const tag = el.tagName.toLowerCase();
    if (tag === 'textarea') return true;
    if (tag !== 'input') return false;
    return TEXT_TYPES.indexOf((el.getAttribute('type') || 'text').toLowerCase()) >= 0;
  };
  const isToggle = (el) => el && el.tagName === 'INPUT' &&
    ['checkbox', 'radio'].indexOf((el.getAttribute('type') || '').toLowerCase()) >= 0;

  const lastValue = new WeakMap();
  document.addEventListener('focusin', (event) => {
    const el = event.composedPath()[0];
    if (isFillable(el)) lastValue.set(el, el.value);
  }, true);

  const flushFill = (el) => {
    if (!isFillable(el) || el.value === lastValue.get(el)) return;
    lastValue.set(el, el.value);
    const isPassword = (el.getAttribute('type') || '').toLowerCase() === 'password';
    return emit(el, { kind: 'fill', value: isPassword ? '' : el.value, isPassword: isPassword });
  };

  const INTERACTIVE = 'a[href],button,summary,label,input,select,textarea,' +
    '[role=button],[role=link],[role=menuitem],[role=tab],[role=checkbox],[role=radio],[role=switch],[onclick]';

  const clickTarget = (event) => {
    const origin = event.composedPath()[0];
    if (!origin || origin.nodeType !== 1) return null;
    const el = origin.closest(INTERACTIVE) || origin;
    const tag = el.tagName.toLowerCase();
    if (isFillable(el) || tag === 'select') return null;
    if (isToggle(el)) return null;
    if (tag === 'label' && el.control) return null;
    return el;
  };

  document.addEventListener('click', (event) => {
    // detail > 1 is the 2nd/3rd click of a multi-click; the dblclick event reports it.
    if (!event.isTrusted || event.button !== 0 || event.detail > 1) return;
    const el = clickTarget(event);
    if (el) void emit(el, { kind: 'click', doubleClick: false });
  }, true);

  document.addEventListener('dblclick', (event) => {
    if (!event.isTrusted) return;
    const el = clickTarget(event);
    if (el) void emit(el, { kind: 'click', doubleClick: true });
  }, true);

  document.addEventListener('change', (event) => {
    if (!event.isTrusted) return;
    const el = event.composedPath()[0];
    if (!el || !el.tagName) return;
    if (isToggle(el)) {
      void emit(el, { kind: 'check', checked: el.checked });
    } else if (el.tagName === 'SELECT') {
      const option = el.options[el.selectedIndex];
      void emit(el, { kind: 'select', value: el.value, label: option ? clean(option.text) : '' });
    } else {
      void flushFill(el);
    }
  }, true);

  document.addEventListener('keydown', (event) => {
    if (!event.isTrusted) return;
    const el = event.composedPath()[0];
    if (event.key === 'Escape') {
      void send({ kind: 'press', key: 'Escape' });
    } else if (event.key === 'Enter' && isFillable(el) && el.tagName === 'INPUT') {
      // Commit the typed value first so the order is fill, then Enter.
      void Promise.resolve(flushFill(el)).then(() => send({ kind: 'press', key: 'Enter' }));
    }
  }, true);
})();`;
