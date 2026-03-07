/**
 * Re-exports from the shared clipping renderer.
 * The single source of truth lives in shared/clippingRenderer.ts
 * and is used by both the frontend (Preview & Envio) and the backend (scheduler).
 */
export {
  renderClippingHTML,
  buildClippingGroups,
  defaultClippingStyles,
  LOW_PRIORITY_THEMES,
} from '@shared/clippingRenderer';

export type {
  ClippingArticle,
  ClippingThemeGroup,
  ClippingTemplateStyles,
} from '@shared/clippingRenderer';
