import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { RpcMethod, type ProjectResource } from '@vibetesting/contracts';
import { ErrorBanner } from '../../components/ErrorBanner.tsx';
import { Field } from '../../components/Field.tsx';
import { NavigationRestrictionField } from '../../components/NavigationRestrictionField.tsx';
import { Limits, cleanLine, cleanText, normalizeUrl } from '../../lib/input-filters.ts';
import {
  engineRequest,
  toEngineRequestError,
  type EngineRequestError,
} from '../../lib/engine-client.ts';

interface ProjectFormProps {
  /** Existing project to edit; omitted to create a new one. */
  project?: ProjectResource;
  onSaved: (project: ProjectResource) => void;
  onCancel: () => void;
}

export function ProjectForm({ project, onSaved, onCancel }: ProjectFormProps) {
  const { t } = useTranslation();
  const [name, setName] = useState(project?.name ?? '');
  const [description, setDescription] = useState(project?.description ?? '');
  const [environmentName, setEnvironmentName] = useState(t('environments.defaultName'));
  const [baseUrl, setBaseUrl] = useState('');
  const [restrictNavigation, setRestrictNavigation] = useState(true);
  const [error, setError] = useState<EngineRequestError>();
  const [saving, setSaving] = useState(false);

  async function save(): Promise<ProjectResource> {
    const normalizedDescription = description.trim() === '' ? null : description;
    if (project) {
      // Send only what changed: absent fields stay untouched on the engine.
      return engineRequest(RpcMethod.ProjectsUpdate, {
        id: project.id,
        ...(name !== project.name ? { name } : {}),
        ...(normalizedDescription !== project.description
          ? { description: normalizedDescription }
          : {}),
      });
    }
    return engineRequest(RpcMethod.ProjectsCreate, {
      name,
      description: normalizedDescription,
      ...(baseUrl.trim() !== ''
        ? {
            initialEnvironment: {
              name: environmentName,
              baseUrl: baseUrl.trim(),
              restrictNavigation,
            },
          }
        : {}),
    });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(undefined);
    try {
      onSaved(await save());
    } catch (caught) {
      setError(toEngineRequestError(caught));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="panel" onSubmit={(event) => void submit(event)} noValidate>
      <div className="panel-head">
        <h2>{project ? t('projects.editTitle') : t('projects.createTitle')}</h2>
      </div>
      <div className="panel-body stack">
        <Field
          label={t('projects.name')}
          tip={t('projects.nameTip')}
          counter={{ value: name.length, max: Limits.name }}
          errorKey={error?.issueFor('name')}
        >
          {({ id, invalid, describedBy }) => (
            <input
              id={id}
              className="input"
              value={name}
              maxLength={Limits.name}
              onChange={(event) => setName(cleanLine(event.target.value))}
              aria-invalid={invalid}
              aria-describedby={describedBy}
              placeholder={t('projects.namePlaceholder')}
              autoFocus
            />
          )}
        </Field>
        <Field
          label={t('projects.description')}
          trailing={<span className="faint"> · {t('common.optional')}</span>}
          counter={{ value: description.length, max: Limits.description }}
          errorKey={error?.issueFor('description')}
        >
          {({ id, invalid, describedBy }) => (
            <textarea
              id={id}
              className="textarea"
              value={description}
              maxLength={Limits.description}
              placeholder={t('projects.descriptionPlaceholder')}
              onChange={(event) => setDescription(cleanText(event.target.value))}
              aria-invalid={invalid}
              aria-describedby={describedBy}
            />
          )}
        </Field>
        {project ? null : (
          <>
            <div className="grid-2">
              <Field
                label={t('environments.name')}
                errorKey={error?.issueFor('initialEnvironment.name')}
              >
                {({ id, invalid, describedBy }) => (
                  <input
                    id={id}
                    className="input"
                    value={environmentName}
                    maxLength={Limits.name}
                    placeholder={t('environments.namePlaceholder')}
                    onChange={(event) => setEnvironmentName(cleanLine(event.target.value))}
                    aria-invalid={invalid}
                    aria-describedby={describedBy}
                  />
                )}
              </Field>
              <Field
                label={t('environments.baseUrl')}
                tip={t('environments.baseUrlTip')}
                hint={t('projects.initialEnvironmentHint')}
                errorKey={error?.issueFor('initialEnvironment.baseUrl')}
              >
                {({ id, invalid, describedBy }) => (
                  <input
                    id={id}
                    className="input mono"
                    inputMode="url"
                    autoCapitalize="none"
                    spellCheck={false}
                    maxLength={Limits.url}
                    value={baseUrl}
                    onChange={(event) => setBaseUrl(event.target.value.replace(/\s/g, ''))}
                    onBlur={() => setBaseUrl(normalizeUrl(baseUrl))}
                    aria-invalid={invalid}
                    aria-describedby={describedBy}
                    placeholder="https://staging.example.com"
                  />
                )}
              </Field>
            </div>
            <NavigationRestrictionField
              restricted={restrictNavigation}
              onChange={setRestrictNavigation}
            />
          </>
        )}
        {error && error.issues.length === 0 ? <ErrorBanner error={error} /> : null}
      </div>
      <div className="dialog-actions">
        <button type="button" className="button button-ghost" onClick={onCancel}>
          {t('common.cancel')}
        </button>
        <button type="submit" className="button button-primary" disabled={saving}>
          {saving ? t('common.saving') : project ? t('common.save') : t('projects.create')}
        </button>
      </div>
    </form>
  );
}
