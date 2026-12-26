import axios from 'axios';

/** The server asks before saving a likely duplicate, clash or past date. */
export const needsConfirmation = (error: unknown): boolean =>
  axios.isAxiosError(error) && (error.response?.data as { confirm?: boolean } | undefined)?.confirm === true;

export const getErrorMessage = (error: unknown): string => {
  if (axios.isAxiosError(error)) {
    const message = (error.response?.data as { error?: unknown } | undefined)?.error;
    if (typeof message === 'string') return message;
    if (!error.response) return 'No connection to the server. Check your network and try again.';
    return 'The request could not be completed.';
  }
  return error instanceof Error ? error.message : 'The request could not be completed.';
};
