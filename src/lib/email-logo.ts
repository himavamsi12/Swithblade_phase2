import { siteConfig } from "@/config/site";

/**
 * The site's logo (star, wordmark and ™) for the top of emails. Mail apps
 * can't load the site's SVGs or fonts, so this is a PNG of the header logo
 * (public/email/logo.png, 4× for sharp screens) linking to the shop. If
 * images are blocked, the alt text shows in the logo's letter-spaced style.
 */
export function emailLogoHtml(): string {
  const src = new URL("/email/logo.png", siteConfig.url).toString();
  const home = new URL("/", siteConfig.url).toString();
  return `<a href="${home}" style="text-decoration:none"><img src="${src}" width="184" height="26" alt="${siteConfig.name.toUpperCase()}" style="display:block;border:0;outline:none;width:184px;height:26px;font:600 20px/26px Helvetica, Arial, sans-serif;letter-spacing:2px;color:#000" /></a>`;
}
