/** The ZAP wordmark (light letters, lime bolt) on a dark plate, for use on any colour. Files: public/brand/zap-wordmark-light.png and -dark.png (built from the supplied transparent file with a flat lime bolt). */
export const WORDMARK_LIGHT = '/brand/zap-wordmark-light.png', WORDMARK_DARK = '/brand/zap-wordmark-dark.png';
export const wordmark = (): string => `<span class="plate"><img src="${WORDMARK_LIGHT}" alt="ZAP" draggable="false"></span>`;
