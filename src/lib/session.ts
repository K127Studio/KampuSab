/** Tells visitors apart. There is no login: losing the cookie means losing the projects. */
export const SESSION_COOKIE = "kampusab-session";
/** Renewed at every visit; projects nobody opened for as long are deleted. */
export const SESSION_DAYS = 30;

export const isSessionId = (value: string | undefined): value is string =>
  /^[a-f0-9]{64}$/.test(value ?? "");
