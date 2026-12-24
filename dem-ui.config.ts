"use client"; // the theme's icons must reach the provider on the client

import { defineConfig } from "@dem-ui/next";
import neobrutalism from "@dem-ui/theme-neobrutalism";

const CARD = "rounded-(--ui-radius-card)";
const CONTROL = "rounded-(--ui-radius-control) mb-1";
const PRESS =
  "hover:shadow-[2px_2px_0_var(--color-black)] active:shadow-none";

/**
 * Chocolate ink, round corners, the mascot's colours. The colours and
 * fonts are CSS variables in globals.css; here is only what the theme hard-codes in its recipes.
 * Labels follow the interface language, so the layout passes them.
 */
export default defineConfig({
  theme: neobrutalism,
  defaults: {
    table: { isHoverable: true },
    pagination: { variant: "numbered", hideOnSinglePage: true },
  },
  recipes: {
    button: { slots: { root: PRESS } },
    badge: { slots: { root: "whitespace-nowrap" } },
    input: { slots: { field: "focus:shadow-[6px_6px_0_var(--color-black)]", error: "text-(--ks-error)" } },
    switch: { slots: { track: "rounded-full", thumb: "rounded-full" } },
    // Without the extra room on top, buttons touch the line above them.
    card: { variants: { footerBorder: { true: { footer: "border-black not-first:pt-5 pb-6" } } } },
    // Yellow is for actions and what is selected, red for errors, deleting, stopping and closing: headers are neither.
    modal: { slots: { header: "bg-surface-muted text-foreground", close: `${CONTROL} bg-danger text-on-danger` } },
    dataTable: { slots: { root: CARD, head: "bg-surface text-foreground" } },
    // On a surface of its own, like the accordions: its borders are lost on a dark page. The frame is the wrapper's.
    table: {
      slots: { wrapper: `${CARD} border-(length:--ui-border-width) border-black bg-surface shadow-card`, head: "bg-surface-muted" },
      // On phones the round corners eat into the cells: more room along the frame, taken from between the columns.
      variants: { isBordered: { true: "[&_tr>*:first-child]:border-l-0 [&_tr>*:last-child]:border-r-0 [&_thead_th]:border-t-0 [&_tbody_tr:last-child_td]:border-b-0 max-sm:[&_tr>*]:px-2.5 max-sm:[&_tr>*]:py-3.5 max-sm:[&_tr>*:first-child]:pl-5 max-sm:[&_tr>*:last-child]:pr-5" } },
    },
    form: { slots: { card: CARD, toggleRow: CARD, note: CARD, sectionIconBox: CONTROL } },
    paragraph: { variants: { variant: { error: "text-(--ks-error)" } } },
    progress: {
      slots: {
        bar: "h-5 appearance-none overflow-hidden rounded-full border-(length:--ui-border-width) border-black [&::-webkit-progress-bar]:bg-surface-muted [&::-webkit-progress-value]:bg-success [&::-moz-progress-bar]:bg-success",
      },
    },
    // The shadow takes 4px of the margin.
    accordion: { slots: { root: `${CONTROL} mb-4 last:mb-1` } },
    quote: { slots: { root: `${CARD} ks-tint [--ks-tint:var(--ks-sun)] [--ks-chip:var(--ks-sun-chip)] bg-(--ks-tint)`, iconStart: "text-(--ks-mark)", iconEnd: "text-(--ks-mark)", meta: "text-current/75" } }, // yellow, and petrol in the dark
    tabHeading: { slots: { root: "mb-6" } },
    // The padding is on .ks-page instead, for the crosses to reach the edges.
    adminShell: { slots: { root: "bg-(--ks-page)", content: "p-0 md:p-0" } },
    adminSidebar: { slots: { root: "w-4/5 max-w-sm md:w-64", logo: "h-20 bg-secondary text-on-secondary", item: CONTROL } },
    // The name of the page is also its heading, right below: it shows only where there is plenty of room.
    // The menu is a plain icon, as large and as bold as the ones in the buttons next to it.
    adminHeader: { slots: {
      root: "h-20", title: "hidden lg:block",
      menu: "text-foreground hover:border-transparent hover:bg-transparent [&_svg]:size-6 [&_svg]:stroke-[3.5]",
    } },
  },
});
