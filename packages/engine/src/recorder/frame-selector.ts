/**
 * Function (as a string, like the capture script, so the bundler cannot inject
 * helpers) evaluated on an `<iframe>` element: returns a selector that finds that
 * element among the iframes of the document that contains it. It prefers stable
 * attributes and falls back to the iframe's position.
 *
 * Do not use backticks or dollar-brace sequences inside this string.
 */
export const frameSelectorScript = String.raw`(element) => {
  const tag = element.tagName.toLowerCase();
  const quote = (value) => JSON.stringify(value);
  const candidates = [];
  if (element.id) candidates.push(tag + '[id=' + quote(element.id) + ']');
  for (const attribute of ['name', 'title', 'data-testid']) {
    const value = element.getAttribute(attribute);
    if (value) candidates.push(tag + '[' + attribute + '=' + quote(value) + ']');
  }
  const root = element.ownerDocument;
  for (const selector of candidates) {
    try {
      const found = root.querySelectorAll(selector);
      if (found.length === 1 && found[0] === element) return selector;
    } catch (error) {
      // An attribute value the selector cannot express: try the next one.
    }
  }
  const siblings = Array.from(root.querySelectorAll(tag));
  return tag + ' >> nth=' + siblings.indexOf(element);
}`;
