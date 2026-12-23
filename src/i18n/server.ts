import "server-only";
import { cookies } from "next/headers";
import { LOCALE_COOKIE, messages, toLocale } from "./messages";

export async function getI18n() {
  const locale = toLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  return { locale, t: messages[locale] };
}
