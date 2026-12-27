/** Same rule as the server. */
export const passwordProblem = (password: string): string | undefined => (password.length >= 10 && /\p{L}/u.test(password) && /\d/.test(password) ? undefined : 'Use at least 10 characters, with letters and numbers.');
