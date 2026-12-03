import {
  StepType,
  type AssertCheck,
  isFragileLocator,
  type Locator,
  type LocatorCandidate,
  type Step,
  type ValueSource,
} from '@vibetesting/workflow-schema';

/** The subset of i18next's `t` the summaries need (keeps this module easy to test). */
export type Translate = (key: string, options?: Record<string, unknown>) => string;

const MAX_TEXT = 60;

function shorten(text: string): string {
  return text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT - 1)}…` : text;
}

/** Human description of how an element is found, e.g. `button “Sign in”`. */
export function describeLocator(t: Translate, locator: LocatorCandidate): string {
  switch (locator.strategy) {
    case 'role': {
      // ARIA roles are shown in the user's language; unknown roles keep their technical name.
      const role = t(`steps.roles.${locator.value}`, { defaultValue: locator.value });
      return locator.name
        ? t('steps.locator.roleNamed', { role, name: shorten(locator.name) })
        : t('steps.locator.role', { role });
    }
    case 'label':
      return t('steps.locator.label', { value: shorten(locator.value) });
    case 'text':
      return t('steps.locator.text', { value: shorten(locator.value) });
    case 'testId':
      return t('steps.locator.testId', { value: shorten(locator.value) });
    case 'css':
      return t('steps.locator.css', { value: shorten(locator.value) });
  }
}

/** Text to show for an expected value: the text itself or `$NAME` for a variable. */
function describeExpected(source: ValueSource): string {
  return source.kind === 'variable' ? `$${source.name}` : `“${shorten(source.text)}”`;
}

/** One-line description of what an assertion verifies. */
function describeAssertion(t: Translate, check: AssertCheck): string {
  const where = (locator: Locator) => describeLocator(t, locator);
  switch (check.kind) {
    case 'visible':
      return t('steps.summary.assertVisible', { target: where(check.target) });
    case 'hidden':
      return t('steps.summary.assertHidden', { target: where(check.target) });
    case 'text':
      return t(
        check.match === 'equals'
          ? 'steps.summary.assertTextEquals'
          : 'steps.summary.assertTextContains',
        { target: where(check.target), text: describeExpected(check.expected) },
      );
    case 'value':
      return t('steps.summary.assertValue', {
        target: where(check.target),
        text: describeExpected(check.expected),
      });
    case 'count':
      return t(
        check.comparison === 'equals'
          ? 'steps.summary.assertCountEquals'
          : 'steps.summary.assertCountAtLeast',
        { target: where(check.target), count: check.n },
      );
    case 'url':
      return t('steps.summary.assertUrl', { text: shorten(check.contains) });
    case 'title':
      return t('steps.summary.assertTitle', { text: shorten(check.contains) });
    case 'noFailedRequests':
      return check.urlContains === undefined
        ? t('steps.summary.assertNoFailedRequests')
        : t('steps.summary.assertNoFailedRequestsTo', { text: shorten(check.urlContains) });
  }
}

/** One-line, translated description of what a step does. */
export function describeStep(t: Translate, step: Step): string {
  const where = (locator: Locator) => describeLocator(t, locator);

  switch (step.type) {
    case StepType.Navigate:
      return t('steps.summary.navigate', { url: shorten(step.url) });
    case StepType.Click: {
      const key = step.doubleClick
        ? 'doubleClick'
        : step.button === 'right'
          ? 'rightClick'
          : step.button === 'middle'
            ? 'middleClick'
            : 'click';
      return t(`steps.summary.${key}`, { target: where(step.target) });
    }
    case StepType.Fill:
      return step.value.kind === 'variable'
        ? t('steps.summary.fillVariable', { target: where(step.target), name: step.value.name })
        : t('steps.summary.fillText', {
            target: where(step.target),
            text: shorten(step.value.text),
          });
    case StepType.Select:
      return t('steps.summary.select', {
        target: where(step.target),
        option: shorten(step.option.value),
      });
    case StepType.Check:
      return t(step.checked ? 'steps.summary.check' : 'steps.summary.uncheck', {
        target: where(step.target),
      });
    case StepType.Press:
      return step.target
        ? t('steps.summary.pressOn', { key: step.key, target: where(step.target) })
        : t('steps.summary.press', { key: step.key });
    case StepType.Hover:
      return t('steps.summary.hover', { target: where(step.target) });
    case StepType.Upload:
      return t('steps.summary.upload', { count: step.files.length, target: where(step.target) });
    case StepType.Drag:
      return t('steps.summary.drag', { source: where(step.source), target: where(step.target) });
    case StepType.SwitchTab:
      return t(
        step.to === 'new' ? 'steps.summary.switchTabNew' : 'steps.summary.switchTabPrevious',
      );
    case StepType.Assert:
      return describeAssertion(t, step.check);
    case StepType.WaitFor: {
      const { condition } = step;
      switch (condition.kind) {
        case 'visible':
          return t('steps.summary.waitVisible', { target: where(condition.target) });
        case 'hidden':
          return t('steps.summary.waitHidden', { target: where(condition.target) });
        case 'url':
          return t('steps.summary.waitUrl', { text: shorten(condition.contains) });
        case 'delay':
          return t('steps.summary.waitDelay', { seconds: condition.ms / 1000 });
      }
    }
  }
}

/** Every element locator a step relies on (for fragility and fallback hints). */
export function locatorsOf(step: Step): Locator[] {
  switch (step.type) {
    case StepType.Click:
    case StepType.Fill:
    case StepType.Select:
    case StepType.Check:
    case StepType.Hover:
    case StepType.Upload:
      return [step.target];
    case StepType.Press:
      return step.target ? [step.target] : [];
    case StepType.Drag:
      return [step.source, step.target];
    case StepType.WaitFor:
      return 'target' in step.condition ? [step.condition.target] : [];
    case StepType.Assert:
      return 'target' in step.check ? [step.check.target] : [];
    case StepType.Navigate:
    case StepType.SwitchTab:
      return [];
  }
}

/** True when the step depends on a CSS selector, which breaks easily with markup changes. */
export function hasFragileLocator(step: Step): boolean {
  return locatorsOf(step).some(isFragileLocator);
}

export function fallbackCount(step: Step): number {
  return locatorsOf(step).reduce((total, locator) => total + locator.fallbacks.length, 0);
}

/** True when a target lives inside an iframe. */
export function isInFrame(step: Step): boolean {
  return locatorsOf(step).some(({ frames }) => (frames?.length ?? 0) > 0);
}
