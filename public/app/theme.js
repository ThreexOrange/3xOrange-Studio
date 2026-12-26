// Runs before the first paint so the page never flashes the wrong theme.
document.documentElement.classList.toggle('light', (() => { try { return localStorage.getItem('3xorange-studio:theme') === 'light'; } catch { return false; } })());
