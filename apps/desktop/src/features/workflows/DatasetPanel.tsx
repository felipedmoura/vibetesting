import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RpcMethod, type DatasetResource } from '@vibetesting/contracts';
import { ErrorBanner } from '../../components/ErrorBanner.tsx';
import { parseCsv, toCsv } from '../../lib/dataset-csv.ts';
import {
  engineRequest,
  toEngineRequestError,
  type EngineRequestError,
} from '../../lib/engine-client.ts';

interface DatasetPanelProps {
  workflowId: string;
  dataset: DatasetResource;
  disabled: boolean;
  onSaved: (dataset: DatasetResource) => void;
}

/** Edits the table of values a workflow can be run with, as CSV text. */
export function DatasetPanel({ workflowId, dataset, disabled, onSaved }: DatasetPanelProps) {
  const { t } = useTranslation();
  const saved = toCsv(dataset);
  const [text, setText] = useState(saved);
  const [parseError, setParseError] = useState<string>();
  const [error, setError] = useState<EngineRequestError>();
  const [saving, setSaving] = useState(false);

  async function save() {
    setParseError(undefined);
    setError(undefined);
    const parsed = parseCsv(text);
    if (!parsed.ok) {
      setParseError(parsed.errorKey);
      return;
    }
    setSaving(true);
    try {
      onSaved(
        await engineRequest(RpcMethod.WorkflowsDatasetSet, { id: workflowId, ...parsed.table }),
      );
    } catch (caught) {
      setError(toEngineRequestError(caught));
    } finally {
      setSaving(false);
    }
  }

  const issues = error?.issues ?? [];

  return (
    <div className="stack">
      <p className="muted" style={{ margin: 0 }}>
        {t('dataset.hint')}
      </p>
      <label className="stack" style={{ gap: 6 }}>
        <span>{t('dataset.label')}</span>
        <textarea
          className="input mono"
          rows={6}
          value={text}
          spellCheck={false}
          disabled={disabled || saving}
          onChange={(event) => setText(event.target.value)}
        />
      </label>
      {parseError ? (
        <p className="banner" role="alert" style={{ margin: 0 }}>
          {t(parseError)}
        </p>
      ) : null}
      <ErrorBanner error={issues.length > 0 ? undefined : error} />
      {issues.length > 0 ? (
        <ul className="warning-list" role="alert">
          {issues.map((issue) => (
            <li key={`${issue.path}:${issue.key}`} className="banner">
              {t(issue.key)}
            </li>
          ))}
        </ul>
      ) : null}
      <div className="row">
        <button
          type="button"
          className="button button-primary button-small"
          disabled={disabled || saving || text === saved}
          onClick={() => void save()}
        >
          {saving ? t('common.saving') : t('dataset.save')}
        </button>
        <span className="faint">{t('dataset.summary', { count: dataset.rows.length })}</span>
      </div>
    </div>
  );
}
