// Runs before the page is drawn, so a saved choice never flashes the wrong theme.
// With nothing saved, the page follows the visitor's own device setting.
try { const t = localStorage.getItem('theme'); if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t; } catch {}
