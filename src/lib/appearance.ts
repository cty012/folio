// Reader display preferences, kept in this browser only.
export const THEME_KEY = "folio:theme";
export const SIZE_KEY = "folio:reading-size";
export const SIZES = 5;
export const DEFAULT_SIZE = 2;

/** Choices shown in the Aa menu, each stored under its key and applied as a data attribute on <html>. The first value is the default. */
export const READING_OPTIONS = {
  font: { key: "folio:reading-font", attribute: "readingFont", values: ["serif", "sans"] },
  spacing: { key: "folio:line-spacing", attribute: "lineSpacing", values: ["normal", "compact", "loose"] },
  width: { key: "folio:page-width", attribute: "pageWidth", values: ["normal", "narrow", "wide"] },
} as const;
export type ReadingOption = keyof typeof READING_OPTIONS;

// Inlined in <head>: runs before first paint so a saved choice never flashes the other theme or layout.
export const appearanceScript = `(function(){try{var d=document.documentElement,t=localStorage.getItem("${THEME_KEY}"),s=localStorage.getItem("${SIZE_KEY}");if(t==="light"||t==="dark")d.dataset.theme=t;if(/^[0-${SIZES - 1}]$/.test(s||""))d.dataset.readingSize=s;${
  Object.values(READING_OPTIONS).map(option => `var ${option.attribute}=localStorage.getItem("${option.key}");if(${JSON.stringify(option.values.slice(1))}.indexOf(${option.attribute})>=0)d.dataset.${option.attribute}=${option.attribute};`).join("")
}}catch(e){}})()`;
/** Where the reader last opened a chapter of this novel; read by the novel page's Continue button. */
export const lastReadKey = (novelId: string) => `folio:last-read:${novelId}`;
