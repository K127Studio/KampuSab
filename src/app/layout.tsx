import type { Metadata } from "next";
import { DemProvider } from "@dem-ui/next";
import { getColorMode } from "@dem-ui/next/server";
import { LocaleProvider } from "@/i18n/client";
import { getI18n } from "@/i18n/server";
import { isGeminiReady } from "@/server/projects";
import { AppShell } from "@/components/AppShell";
import config from "../../dem-ui.config";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: { default: "KampuSab", template: "%s · KampuSab" }, description: t.description };
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const { locale, t } = await getI18n();
  return (
    <html lang={locale}>
      <body className="antialiased">
        <DemProvider config={config} labels={t.ui} colorMode={{ defaultMode: await getColorMode() }}>
          <LocaleProvider locale={locale}>
            <AppShell isTestMode={!isGeminiReady()}>{children}</AppShell>
          </LocaleProvider>
        </DemProvider>
      </body>
    </html>
  );
}
