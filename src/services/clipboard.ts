/** Copy with a WebView-safe fallback when the asynchronous Clipboard API is unavailable. */
export async function copyText(value: string): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(value);
      return;
    } catch {
      // Fall through to the selection-based fallback.
    }
  }

  if (typeof document === 'undefined') throw new Error('Copy is not available on this device.');
  const field = document.createElement('textarea');
  field.value = value;
  field.setAttribute('readonly', '');
  field.style.position = 'fixed';
  field.style.opacity = '0';
  document.body.appendChild(field);
  field.select();
  const copied = document.execCommand('copy');
  field.remove();
  if (!copied) throw new Error('Copy is not available. You can select the notes instead.');
}
