export class ApiError extends Error {
  constructor(message, status, details = null, data = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.details = details;
    this.data = data;
  }
}

// Always use relative /api/... paths so httpOnly cookies stay first-party
// via Vite's dev proxy and Vercel's production rewrite.
export async function apiRequest(path, options = {}) {
  const { body, headers, ...rest } = options;

  const response = await fetch(path, {
    credentials: "include",
    headers: {
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
    ...rest,
  });

  const contentType = response.headers.get("content-type") || "";
  const isJson = contentType.includes("application/json");
  const data = isJson ? await response.json().catch(() => null) : null;

  if (!response.ok) {
    const message =
      data?.error ||
      data?.message ||
      (response.status === 429
        ? "Too many attempts. Please wait a moment and try again."
        : "Something went wrong. Please try again.");
    throw new ApiError(message, response.status, data?.details || null, data);
  }

  return data;
}
