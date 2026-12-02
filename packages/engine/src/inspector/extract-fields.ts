/**
 * Expression evaluated in the page to list its visible form controls. Plain
 * JavaScript in a string (like the capture script) so the bundler cannot
 * inject helpers into it. It only reads the DOM and returns plain data:
 * values typed in the fields are never read.
 *
 * Do not use backticks or dollar-brace sequences inside this string.
 */
export const extractFieldsScript = String.raw`(() => {
  const SKIPPED_TYPES = ['hidden', 'submit', 'button', 'reset', 'image', 'file', 'range', 'color'];
  const MAX_FIELDS = 100;
  const MAX_OPTIONS = 50;
  const clean = (text) => (text || '').replace(/\s+/g, ' ').trim().slice(0, 200);

  const isVisible = (element) => {
    const box = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    return box.width > 0 && box.height > 0 && style.visibility !== 'hidden' && style.display !== 'none';
  };

  const forms = Array.from(document.forms);
  const fields = [];
  for (const element of document.querySelectorAll('input, select, textarea')) {
    if (fields.length >= MAX_FIELDS) break;
    const tag = element.tagName.toLowerCase();
    const type = (element.getAttribute('type') || (tag === 'input' ? 'text' : '')).toLowerCase();
    if (tag === 'input' && SKIPPED_TYPES.includes(type)) continue;
    if (!isVisible(element)) continue;

    const labels = element.labels ? Array.from(element.labels).map((label) => clean(label.textContent)) : [];
    const options =
      tag === 'select'
        ? Array.from(element.options)
            .filter((option) => option.value !== '')
            .slice(0, MAX_OPTIONS)
            .map((option) => clean(option.textContent))
        : [];

    const rect = element.getBoundingClientRect();
    fields.push({
      box: {
        x: rect.left + window.scrollX,
        y: rect.top + window.scrollY,
        width: rect.width,
        height: rect.height,
      },
      formIndex: element.form ? forms.indexOf(element.form) : -1,
      tag,
      type,
      id: element.id || '',
      name: element.getAttribute('name') || '',
      label: labels.filter(Boolean).join(' '),
      ariaLabel: clean(element.getAttribute('aria-label')),
      placeholder: clean(element.getAttribute('placeholder')),
      title: clean(element.getAttribute('title')),
      testId: element.getAttribute('data-testid') || '',
      required: element.required === true,
      options,
    });
  }
  const root = document.documentElement;
  return {
    title: clean(document.title),
    fields,
    page: { width: root.scrollWidth, height: root.scrollHeight },
  };
})()`;
