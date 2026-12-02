import { PageFieldKind } from '@vibetesting/contracts';
import { LocatorStrategy, type LocatorCandidate } from '@vibetesting/workflow-schema';

/** A form control as read from the page, before anything is derived from it. */
export interface RawField {
  /** Index of the enclosing `<form>` in document order, or -1 outside any form. */
  formIndex: number;
  tag: string;
  type: string;
  id: string;
  name: string;
  label: string;
  ariaLabel: string;
  placeholder: string;
  title: string;
  testId: string;
  required: boolean;
  options: string[];
}

const KINDS: Record<string, PageFieldKind> = {
  text: PageFieldKind.Text,
  password: PageFieldKind.Password,
  email: PageFieldKind.Email,
  number: PageFieldKind.Number,
  tel: PageFieldKind.Tel,
  url: PageFieldKind.Url,
  search: PageFieldKind.Search,
  date: PageFieldKind.Date,
  checkbox: PageFieldKind.Checkbox,
  radio: PageFieldKind.Radio,
};

export function kindOf(raw: RawField): PageFieldKind {
  if (raw.tag === 'select') return PageFieldKind.Select;
  if (raw.tag === 'textarea') return PageFieldKind.Textarea;
  return KINDS[raw.type] ?? PageFieldKind.Text;
}

/** ARIA role of the control, or undefined when Playwright cannot query it by role. */
function roleOf(kind: PageFieldKind): string | undefined {
  switch (kind) {
    case PageFieldKind.Checkbox:
      return 'checkbox';
    case PageFieldKind.Radio:
      return 'radio';
    case PageFieldKind.Select:
      return 'combobox';
    case PageFieldKind.Number:
      return 'spinbutton';
    case PageFieldKind.Search:
      return 'searchbox';
    case PageFieldKind.Password:
    case PageFieldKind.Date:
      return undefined; // no ARIA role
    default:
      return 'textbox';
  }
}

/** What the page shows the user for this control. */
export function labelOf(raw: RawField): string | null {
  return raw.label || raw.ariaLabel || raw.placeholder || raw.title || null;
}

/** CSS attribute values need their quotes and backslashes escaped. */
function cssString(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

/**
 * Ways to find the control, most stable first. They are only proposals: the
 * caller keeps the ones that match exactly one element of the live page.
 */
export function locatorCandidates(raw: RawField): LocatorCandidate[] {
  const kind = kindOf(raw);
  const candidates: LocatorCandidate[] = [];

  const role = roleOf(kind);
  const accessibleName = raw.ariaLabel || raw.label || raw.placeholder || raw.title;
  if (role && accessibleName) {
    candidates.push({ strategy: LocatorStrategy.Role, value: role, name: accessibleName });
  }
  if (raw.label) candidates.push({ strategy: LocatorStrategy.Label, value: raw.label });
  if (raw.testId) candidates.push({ strategy: LocatorStrategy.TestId, value: raw.testId });
  if (/^[A-Za-z][\w-]*$/.test(raw.id)) {
    candidates.push({ strategy: LocatorStrategy.Css, value: `#${raw.id}` });
  } else if (raw.name) {
    candidates.push({
      strategy: LocatorStrategy.Css,
      value: `${raw.tag}[name="${cssString(raw.name)}"]`,
    });
  }
  return candidates;
}

const MAX_NAME_LENGTH = 64;

/** `userName`, `user-name` and `User name` all become `USER_NAME`. */
export function toVariableName(text: string): string {
  const name = text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/[^A-Za-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toUpperCase()
    .slice(0, MAX_NAME_LENGTH);
  return /^[A-Z]/.test(name) ? name : name ? `FIELD_${name}`.slice(0, MAX_NAME_LENGTH) : '';
}

/** Proposed variable name for a control; the caller makes it unique within the page. */
export function suggestVariableName(raw: RawField): string {
  const kind = kindOf(raw);
  if (kind === PageFieldKind.Password) return 'PASSWORD';
  const fromAttributes = toVariableName(raw.name) || toVariableName(raw.id);
  const named = fromAttributes || toVariableName(raw.label) || toVariableName(raw.placeholder);
  if (named) return named;
  return kind === PageFieldKind.Email ? 'EMAIL' : 'FIELD';
}

/** Appends `_2`, `_3`... so every suggested name of a page is different. */
export function makeUnique(names: readonly string[]): string[] {
  const seen = new Map<string, number>();
  return names.map((name) => {
    const count = (seen.get(name) ?? 0) + 1;
    seen.set(name, count);
    return count === 1 ? name : `${name}_${count}`.slice(-MAX_NAME_LENGTH);
  });
}
