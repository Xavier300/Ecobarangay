type Subscription = { remove: () => void };

// Stop the native watcher on success, failure, timeout, or screen exit.
export function firstLocationFix<T>(
  subscribe: (
    onLocation: (location: T) => void,
    onError: (reason: string) => void,
  ) => Promise<Subscription>,
  signal: AbortSignal,
  timeoutMs = 25000,
): Promise<T> {
  return new Promise((resolve, reject) => {
    let finished = false;
    let subscription: Subscription | undefined;
    const finish = (action: () => void) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      subscription?.remove();
      action();
    };
    const abort = () => finish(() => reject(new Error("Location request canceled.")));
    const timer = setTimeout(
      () =>
        finish(() =>
          reject(
            new Error(
              "GPS could not find your location. Move near a window or outdoors and try again, or enter a landmark manually.",
            ),
          ),
        ),
      timeoutMs,
    );
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) {
      abort();
      return;
    }
    void subscribe(
      (location) => finish(() => resolve(location)),
      (reason) => finish(() => reject(new Error(reason))),
    ).then(
      (watcher) => {
        // A callback or cancellation can happen before native setup resolves.
        if (finished) watcher.remove();
        else subscription = watcher;
      },
      (cause: unknown) => finish(() => reject(cause)),
    );
  });
}
