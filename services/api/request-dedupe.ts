const inFlightGetRequests = new Map<string, Promise<unknown>>();

export function runApiRequest<T>(
  method: "GET" | "POST" | "PATCH" | "DELETE",
  url: string,
  accessToken: string | null,
  request: () => Promise<T>,
): Promise<T> {
  if (method !== "GET") {
    inFlightGetRequests.clear();
    return Promise.resolve()
      .then(request)
      .finally(() => inFlightGetRequests.clear());
  }

  const key = JSON.stringify([url, accessToken]);
  const existingRequest = inFlightGetRequests.get(key);
  if (existingRequest) return existingRequest as Promise<T>;

  let pendingRequest: Promise<T>;
  pendingRequest = Promise.resolve()
    .then(request)
    .finally(() => {
      if (inFlightGetRequests.get(key) === pendingRequest) {
        inFlightGetRequests.delete(key);
      }
    });
  inFlightGetRequests.set(key, pendingRequest);
  return pendingRequest;
}
