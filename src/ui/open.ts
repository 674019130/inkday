/* External links leave the app: the system browser in Tauri, a new tab in the browser demo. */
export async function openUrl(href: string) {
  if (!/^https?:\/\//i.test(href) && !/^mailto:/i.test(href)) return;
  if ('__TAURI_INTERNALS__' in window) {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('open_url', { url: href }).catch(() => undefined);
    return;
  }
  window.open(href, '_blank', 'noopener');
}
