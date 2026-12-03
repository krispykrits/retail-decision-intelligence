export function abortableRequest<T>(
  load: (signal: AbortSignal) => Promise<T>,
  onSuccess: (data: T) => void,
  onError: () => void,
) {
  const controller = new AbortController()
  // Let an effect cleaned up synchronously (including React Strict Mode's probe) cancel first.
  queueMicrotask(() => {
    if (controller.signal.aborted) return
    void load(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) onSuccess(data)
      },
      () => {
        if (!controller.signal.aborted) onError()
      },
    )
  })
  return () => controller.abort()
}
