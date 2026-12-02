import type { DomainEvent, DomainEventOf, DomainEventType } from './domain-events.ts';

type Listener<T extends DomainEventType> = (event: DomainEventOf<T>) => void;
type AnyListener = (event: DomainEvent) => void;

/**
 * Synchronous, typed in-process event bus. Listener errors propagate so a
 * failing audit write rolls back the surrounding transaction.
 */
export class EventBus {
  private readonly listeners = new Map<DomainEventType, AnyListener[]>();

  on<T extends DomainEventType>(type: T, listener: Listener<T>): void {
    const current = this.listeners.get(type) ?? [];
    current.push(listener as unknown as AnyListener);
    this.listeners.set(type, current);
  }

  dispatch(event: DomainEvent): void {
    for (const listener of this.listeners.get(event.type) ?? []) {
      listener(event);
    }
  }
}
