export type StatusTone = 'live' | 'ok' | 'busy' | 'bad' | 'off';

export function StatusLight({ tone, label }: { tone: StatusTone; label: string }) {
  return (
    <span className="status" data-tone={tone} role="status">
      {label}
    </span>
  );
}
