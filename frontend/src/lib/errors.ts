import axios from 'axios';

interface ApiErrorShape {
  error?: unknown;
  message?: unknown;
  issues?: Array<{ field?: string; message?: string }>;
}

const stringifyUnknownError = (value: unknown): string | null => {
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (Array.isArray(value) && value.length > 0) {
    const messages = value
      .map((item) => {
        if (typeof item === 'string') return item;
        if (item && typeof item === 'object') {
          const msg = (item as { message?: unknown }).message;
          const path = (item as { path?: unknown; field?: unknown }).field
            ?? (Array.isArray((item as { path?: unknown }).path)
              ? (item as { path: unknown[] }).path.join('.')
              : undefined);
          if (typeof msg === 'string') {
            return path && String(path) !== 'body' ? `${path}: ${msg}` : msg;
          }
        }
        return null;
      })
      .filter((msg): msg is string => Boolean(msg));
    if (messages.length > 0) return messages.join(' · ');
  }
  if (value && typeof value === 'object') {
    const msg = (value as { message?: unknown }).message;
    if (typeof msg === 'string' && msg.trim()) return msg.trim();
  }
  return null;
};

/**
 * Safely extracts a user-displayable string from any Axios, Zod v4, or runtime error.
 * Guarantees a string return value so React never throws on structured error payloads.
 */
export const getErrorMessage = (
  error: unknown,
  fallback = 'The request could not be completed. Please try again.',
): string => {
  if (axios.isAxiosError<ApiErrorShape>(error)) {
    const data = error.response?.data;
    if (data && typeof data === 'object') {
      const fromError = stringifyUnknownError(data.error);
      if (fromError) return fromError;

      const fromIssues = stringifyUnknownError(data.issues);
      if (fromIssues) return fromIssues;

      const fromMessage = stringifyUnknownError(data.message);
      if (fromMessage) return fromMessage;
    }

    if (error.response?.status === 401) {
      return 'Your session has expired. Please sign in again.';
    }
    if (error.response?.status === 403) {
      return 'You do not have permission to perform this action.';
    }
    if (error.response?.status === 404) {
      return 'The requested record could not be found.';
    }
    if (error.response?.status === 503) {
      return 'The service is temporarily unavailable. Please try again shortly.';
    }

    if (error.message && error.message !== 'Network Error') {
      return error.message;
    }
    if (error.message === 'Network Error') {
      return 'Unable to reach the server. Check your connection and try again.';
    }
  }

  if (error instanceof Error && error.message.trim()) {
    return error.message.trim();
  }

  return stringifyUnknownError(error) || fallback;
};
