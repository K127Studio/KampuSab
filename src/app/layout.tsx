import { DemProvider } from "@dem-ui/next";
import { getColorMode } from "@dem-ui/next/server";
import { LocaleProvider } from "@/i18n/client";
import { pageMetadata } from "@/i18n/metadata";
import { getI18n } from "@/i18n/server";
import { AppShell } from "@/components/AppShell";
import config from "../../dem-ui.config";
import "./globals.css";

export const generateMetadata = () => pageMetadata("home");

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const { locale, t } = await getI18n();
  return (
    <html lang={locale}>
      <body className="antialiased">
        <DemProvider config={config} labels={t.ui} colorMode={{ defaultMode: await getColorMode() }}>
          <LocaleProvider locale={locale}>
            <AppShell>{children}</AppShell>
          </LocaleProvider>
        </DemProvider>
      </body>
    </html>
  );
}
