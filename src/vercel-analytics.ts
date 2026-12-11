/** Vercel Web Analytics for page view and custom event tracking.
 *  
 *  This module initializes Vercel's Web Analytics when imported. It automatically
 *  tracks page views and provides a track function for custom events.
 *  
 *  The analytics script only loads in production (when deployed to Vercel) and
 *  stays silent in development mode by default.
 */
import { inject } from '@vercel/analytics';

// Initialize Vercel Web Analytics with auto mode detection
inject({
  mode: 'auto', // auto-detects production vs development
  debug: false, // Set to true to see debug logs in development
});

// Re-export the track function for custom event tracking
export { track } from '@vercel/analytics';
