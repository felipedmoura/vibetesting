import {
  fallbackLocale,
  locales,
  type Locale,
  type SettingsResource,
  type UpdateSettingsData,
} from '@vibetesting/contracts';
import type { Database, SettingsRepository } from '@vibetesting/storage';
import type { EventBus } from '../events/event-bus.ts';

const SettingKey = {
  Locale: 'locale',
} as const;

function isLocale(value: string | undefined): value is Locale {
  return value !== undefined && (locales as string[]).includes(value);
}

export class SettingsService {
  constructor(
    private readonly database: Database,
    private readonly settings: SettingsRepository,
    private readonly events: EventBus,
  ) {}

  get(): SettingsResource {
    const stored = this.settings.get(SettingKey.Locale);
    return { locale: isLocale(stored) ? stored : fallbackLocale };
  }

  update(data: UpdateSettingsData): SettingsResource {
    return this.database.transaction(() => {
      if (data.locale !== undefined) this.setLocale(data.locale);
      return this.get();
    });
  }

  setLocale(locale: Locale): void {
    const current = this.get().locale;
    if (current === locale) return;
    this.database.transaction(() => {
      this.settings.set(SettingKey.Locale, locale);
      this.events.dispatch({ type: 'SettingsLocaleUpdated', oldValue: current, newValue: locale });
    });
  }
}
