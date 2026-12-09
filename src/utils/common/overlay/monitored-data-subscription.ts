export interface MonitoredSnapshot<T> {
  payload: T | null;
}

/** Register first, then hydrate. A live update always wins over a stale snapshot. */
export function subscribeMonitoredData<T>(
  listen: (onData: (data: T | null) => void) => Promise<() => void>,
  read: () => Promise<MonitoredSnapshot<T> | null>,
  apply: (data: T | null) => void,
  onError: (error: unknown) => void = () => {},
): () => void {
  let disposed = false;
  let unlisten: (() => void) | undefined;
  let receivedLive = false;

  const hydrate = async () => {
    try {
      const stop = await listen((data) => {
        if (disposed) return;
        receivedLive = true;
        apply(data);
      });
      if (disposed) {
        stop();
        return;
      }
      unlisten = stop;
      if (receivedLive) return;
      const snapshot = await read();
      if (!disposed && !receivedLive && snapshot !== null) apply(snapshot.payload);
    } catch (error) {
      if (!disposed) onError(error);
    }
  };

  void hydrate();
  return () => {
    disposed = true;
    unlisten?.();
  };
}
