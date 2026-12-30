export function $<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id)
  if (!el) throw new Error(`Missing #${id}`)
  return el as T
}
/** Copies text; if the browser refuses, selects it in a visible box instead. */
export async function copyText(button: HTMLButtonElement, text: string): Promise<void> {
  const label = button.dataset.label ??= button.textContent ?? ''
  try { await navigator.clipboard.writeText(text); button.textContent = 'Copied' } catch {
    const box = document.createElement('textarea')
    box.value = text; box.rows = 6; box.style.cssText = 'width:100%;flex:none;font:16px monospace'
    button.parentElement!.before(box); box.select()
    button.textContent = 'Copy it from the box'
  }
  setTimeout(() => { button.textContent = label }, 1800)
}
