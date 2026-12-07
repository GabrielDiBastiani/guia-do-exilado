// Content lives in content/guides/<id>/; npm run content writes guides.generated.ts.
import type { Guide } from './guide-types';
import { GUIDES, GUIDES_EN } from './guides.generated';

export { GUIDES, GUIDES_EN };

export const guidesFor = (lang: string): Guide[] => (lang === 'en' ? GUIDES_EN : GUIDES);
