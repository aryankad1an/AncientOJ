/** Where the scheme a reader chose is kept. */
export const THEME_KEY = "aoj-theme";

/**
 * Runs before paint so the first frame is already in the right scheme. It is
 * kept apart from `ThemeToggle` as the layout prints it on the server, which
 * is handed only a stand-in for what a client file exports.
 */
export const THEME_BOOT = `(function(){try{var t=localStorage.getItem('${THEME_KEY}');if(!t)t=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';document.documentElement.setAttribute('data-theme',t);}catch(e){}})();`;
