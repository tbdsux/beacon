/** Runs before paint to avoid a light flash in dark mode. */
export const themeScript = `(()=>{try{const t=localStorage.getItem("beacon-theme");const d=t?t==="dark":matchMedia("(prefers-color-scheme: dark)").matches;document.documentElement.classList.toggle("dark",d)}catch{}})()`;
