try {
  const meta = document.querySelector('meta[name="theme-color"]');
  const saved = localStorage.getItem('gtex.theme');
  if (saved === 'dark' || (!saved && matchMedia('(prefers-color-scheme: dark)').matches)) {
    document.documentElement.dataset.theme = 'dark';
    if (meta) meta.setAttribute('content', '#000000');
  } else if (saved === 'light') {
    delete document.documentElement.dataset.theme;
    if (meta) meta.setAttribute('content', '#f5f5f7');
  }
} catch {
  /* storage unavailable */
}
