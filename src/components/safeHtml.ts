// Lessons can come from anyone's pull request, so HTML made from Markdown is
// cleaned before it goes into the page: no scripts, no event handlers.
import DOMPurify from 'dompurify'

DOMPurify.addHook('afterSanitizeAttributes', node => {
  // links that leave the site open in a new tab without access to this page
  if (node.tagName === 'A' && /^https?:/i.test(node.getAttribute('href') ?? '')) {
    node.setAttribute('target', '_blank')
    node.setAttribute('rel', 'noopener noreferrer')
  }
})

export const safeHtml = (html: string) => DOMPurify.sanitize(html, { USE_PROFILES: { html: true } })
