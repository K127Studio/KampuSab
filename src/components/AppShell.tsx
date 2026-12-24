"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { AdminHeader, AdminSidebar, Box, Link, LocaleSwitch, Main, Small, Strong, Switch, useStyles, useThemeMode } from "@dem-ui/core";
import { BookOpen, Clapperboard, FolderHeart, Moon } from "lucide-react";
import { useI18n } from "@/i18n/client";
import { LOCALE_COOKIE, LOCALE_NAMES, LOCALES } from "@/i18n/messages";
import { Mascot } from "./Mascot";

function rememberLocale(code: string) {
  document.cookie = `${LOCALE_COOKIE}=${code}; path=/; max-age=31536000; samesite=lax`;
}

/** The parts of Dem UI's AdminShell, put together here: its own menu does not close for a link in the footer. */
export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { locale, t } = useI18n();
  const pages = [
    { name: t.nav.new, href: "/", icon: Clapperboard },
    { name: t.nav.projects, href: "/projects", icon: FolderHeart },
    { name: t.nav.guide, href: "/guide", icon: BookOpen },
  ];
  const { isDark, setIsDark } = useThemeMode();
  const styles = useStyles("adminShell");
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const main = useRef<HTMLElement>(null);
  // The page scrolls inside <main>, where Next.js stops at the first element, below the padding.
  const toTop = () => { if (main.current) main.current.scrollTop = 0; };
  useLayoutEffect(toTop, [pathname]);
  // The page already open changes no path, so a click goes up by itself.
  const onNavigate = () => { setIsMenuOpen(false); toTop(); };
  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));
  return (
    <Box className={styles("root")}>
      {isMenuOpen && <Box className={styles("backdrop")} onClick={() => setIsMenuOpen(false)} aria-hidden />}
      <AdminSidebar
        items={pages}
        pathname={pathname}
        isActive={(item) => isActive(item.href)}
        isOpen={isMenuOpen}
        onNavigate={onNavigate}
        logo={
          <Box className="flex items-center gap-3">
            <Mascot pose="avatar" className="size-12" />
            <Strong className="font-display text-lg">KampuSab</Strong>
          </Box>
        }
        footer={
          <Box className="flex items-center gap-3">
            <Mascot pose="sky" className="h-16 w-auto" />
            <Box className="flex min-w-0 flex-col gap-1">
              <Small isMuted>{t.shell.local}</Small>
              <Small><Link href="/terms" onClick={onNavigate} aria-current={pathname === "/terms" ? "page" : undefined}>{t.terms.title}</Link></Small>
            </Box>
          </Box>
        }
      />
      <Box className={styles("main")}>
        <AdminHeader
          title={pathname === "/terms" ? t.terms.title : pages.find((p) => isActive(p.href))?.name}
          onMenuClick={() => setIsMenuOpen(true)}
        >
          <LocaleSwitch
            locales={LOCALES.map((code) => ({ code, label: LOCALE_NAMES[code] }))}
            value={locale}
            onChange={(code) => { rememberLocale(code); router.refresh(); }}
            triggerProps={{ size: "sm", variant: "outline" }}
            size="sm"
            className="sm:mr-4"
          />
          {/* As tall as the language button, with its corners, shadow and lettering. A phone has room only for the moon. */}
          <Box className="relative flex">
            <Switch
              checked={isDark} onChange={setIsDark} label={t.shell.dark}
              classNames={{
                root: "items-center",
                track: "h-8 w-16 items-center rounded-(--ui-radius-control) px-1 shadow-control",
                thumb: `size-6 rounded-lg ${isDark ? "translate-x-8 bg-on-secondary" : ""}`,
                label: "sr-only font-bold sm:not-sr-only",
              }}
            />
            <Moon aria-hidden className={`pointer-events-none absolute inset-y-0 my-auto size-5 ${isDark ? "left-2.5" : "left-12"}`} />
          </Box>
        </AdminHeader>
        <Main ref={main} className={styles("content")}>
          <Box className="ks-page min-h-full px-4 pt-4 md:px-8 md:pt-8">
            <Box className="mx-auto max-w-6xl">
              {children}
            </Box>
          </Box>
        </Main>
      </Box>
    </Box>
  );
}
