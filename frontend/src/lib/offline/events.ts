// "The outbox changed": the Sell screen saves a bill, the sync engine pushes it soon after. A tiny
// signal in lib, so features and the engine never import each other.

type Listener = () => void;
const listeners = new Set<Listener>();

export function onOutboxChange(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function outboxChanged(): void {
  for (const listener of listeners) listener();
}
