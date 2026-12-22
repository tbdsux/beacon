/**
 * Runs before paint to avoid a light flash in dark mode. An embedded share page can set the theme
 * in its URL; storage may be blocked there, which must not skip the system preference.
 */
export const themeScript = `(()=>{let t=location.pathname.startsWith("/share/")?new URLSearchParams(location.search).get("theme"):null;if(t!=="dark"&&t!=="light"){t=null;try{t=localStorage.getItem("beacon-theme")}catch{}}const d=t?t==="dark":matchMedia("(prefers-color-scheme: dark)").matches;document.documentElement.classList.toggle("dark",d)})()`;
