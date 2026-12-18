try {
  const saved = localStorage.getItem('gtex.theme');
  if (saved === 'dark' || (!saved && matchMedia('(prefers-color-scheme: dark)').matches)) {
    document.documentElement.dataset.theme = 'dark';
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) themeMeta.setAttribute('content', '#0b1220');
  } else if (saved === 'light') {
    delete document.documentElement.dataset.theme;
  }
} catch {
  /* storage unavailable */
}
