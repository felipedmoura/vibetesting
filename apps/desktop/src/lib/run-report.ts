import {
  RunStepStatus,
  runStatusLabel,
  runStepStatusLabel,
  type RunRequestResource,
  type RunResource,
} from '@vibetesting/contracts';
import type { Step } from '@vibetesting/workflow-schema';
import { describeStep, type Translate } from './step-summary.ts';
import { describeOutcome } from './outcome.ts';

export interface RunReportInput {
  t: Translate;
  /** BCP 47 tag used to format dates. */
  language: string;
  workflowName: string;
  environmentName: string;
  run: RunResource;
  steps: readonly Step[];
  requests: readonly RunRequestResource[];
  /** Requests left out of `requests` because of the per-run limit. */
  droppedRequests: number;
  /** Failure screenshots as data URIs, by step id. */
  screenshots: ReadonlyMap<string, string>;
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const STYLE = `
body{font:14px/1.5 system-ui,sans-serif;margin:2rem auto;max-width:960px;padding:0 1rem;color:#1b1f23}
h1{font-size:1.5rem;margin:0 0 .25rem}h2{font-size:1.1rem;margin:2rem 0 .5rem}
.meta{color:#57606a;margin:0}
.badge{display:inline-block;padding:1px 8px;border-radius:10px;font-weight:600;font-size:.85em}
.passed{background:#dafbe1;color:#1a7f37}.failed{background:#ffebe9;color:#cf222e}
.skipped,.cancelled,.running{background:#eaeef2;color:#57606a}
table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:6px 8px;border-bottom:1px solid #d0d7de;vertical-align:top}
td.url{word-break:break-all;font-family:ui-monospace,monospace;font-size:.9em}
tr.bad td{color:#cf222e}.detail{color:#cf222e;margin:.25rem 0 0}
img{max-width:100%;border:1px solid #d0d7de;border-radius:6px;margin-top:.5rem}
footer{margin-top:2rem;color:#57606a;font-size:.85em}`;

/**
 * One self-contained HTML document (inline style, images as data URIs, no scripts and no external
 * resources) describing a run. Every piece of text that came from the user or the page is escaped.
 */
export function buildRunReport(input: RunReportInput): string {
  const { t, run } = input;
  const e = escapeHtml;
  const date = (iso: string) =>
    new Intl.DateTimeFormat(input.language, { dateStyle: 'medium', timeStyle: 'medium' }).format(
      new Date(iso),
    );
  const results = new Map(run.steps.map((result) => [result.stepId, result]));
  const failedRequests = input.requests.filter((request) => request.failed);

  const stepRows = input.steps
    .map((step, index) => {
      const result = results.get(step.id);
      const status = result?.status ?? RunStepStatus.Skipped;
      const detail = result?.detail
        ? `<p class="detail">${e(t('runs.assertionDetail', describeOutcome(t, result.detail)))}</p>`
        : '';
      const error =
        result?.status === RunStepStatus.Failed && result.errorKey
          ? `<p class="detail">${e(t(result.errorKey))}</p>`
          : '';
      const shot = input.screenshots.get(step.id);
      return `<tr><td>${index + 1}</td><td>${e(describeStep(t, step))}${error}${detail}${
        shot ? `<img src="${e(shot)}" alt="${e(t('runs.screenshotAlt'))}">` : ''
      }</td><td><span class="badge ${e(status)}">${e(t(runStepStatusLabel(status)))}</span></td></tr>`;
    })
    .join('');

  const requestRows = [...failedRequests, ...input.requests.filter((request) => !request.failed)]
    .map(
      (request) =>
        `<tr${request.failed ? ' class="bad"' : ''}><td>${e(request.method)}</td><td class="url">${e(
          request.url,
        )}</td><td>${e(request.status === null ? t('runs.network.noResponse') : String(request.status))}</td><td>${
          request.durationMs === null ? '' : `${request.durationMs} ms`
        }</td></tr>`,
    )
    .join('');

  return `<!doctype html>
<html lang="${e(input.language)}">
<head><meta charset="utf-8"><title>${e(t('report.title'))}: ${e(input.workflowName)}</title><style>${STYLE}</style></head>
<body>
<h1>${e(input.workflowName)}</h1>
<p class="meta"><span class="badge ${e(run.status)}">${e(t(runStatusLabel(run.status)))}</span>
 · ${e(t('report.environment', { name: input.environmentName }))}
 · ${e(t('runs.version', { version: run.version }))}${run.datasetRow === null ? '' : ` · ${e(t('runs.row', { row: run.datasetRow }))}`}
 · ${e(t('runs.startedAt', { date: date(run.startedAt) }))}</p>
<h2>${e(t('report.steps'))}</h2>
<table><thead><tr><th>#</th><th>${e(t('report.step'))}</th><th>${e(t('report.result'))}</th></tr></thead><tbody>${stepRows}</tbody></table>
<h2>${e(t('report.network'))}</h2>
<p class="meta">${e(t('runs.network.summary', { total: input.requests.length, failed: failedRequests.length }))}${
    input.droppedRequests > 0
      ? ` ${e(t('runs.network.dropped', { count: input.droppedRequests }))}`
      : ''
  }</p>
${
  requestRows === ''
    ? ''
    : `<table><thead><tr><th>${e(t('runs.network.method'))}</th><th>${e(t('runs.network.address'))}</th><th>${e(
        t('runs.network.status'),
      )}</th><th>${e(t('runs.network.time'))}</th></tr></thead><tbody>${requestRows}</tbody></table>`
}
<footer>${e(t('report.footer', { date: date(new Date().toISOString()) }))} ${e(t('report.privacy'))}</footer>
</body>
</html>
`;
}
