/**
 * Beta feature flags (JS-only source config, OTA-toggleable).
 *
 * Values:
 * - `0`: hidden / disabled for production
 * - `1`: enabled / visible (typically on `dhphuc` / preview builds)
 *
 * New or unfinished features that are too unstable for production live behind a
 * `0`/`1` prop here (never exposed as a user toggle). GitHub CI automatically
 * resets every prop in `BETA_FEATURES` to `0` when merged into `main`
 * (`scripts/set-beta-features.js`). Once the user confirms a feature is stable
 * and ready for `main`, remove its key here and remove its beta checks so it
 * becomes a permanent, streamlined feature.
 *
 * See AGENTS.md ("Beta feature flags") for lifecycle rules.
 */
export const BETA_FEATURES = {
  /** Android 11+ chat bubbles (Settings toggle, "Open in bubble" menu, native push bubble hook). */
  bubbleChat: 1,
  /** Android battery-optimization startup auto-prompt and Settings rows. */
  batteryOptimization: 1,
  /** WebRTC video calls (header video button, video callback, camera/video call flows; voice calls stay enabled). */
  videoCall: 1,
  /** User-triggered OTA rollback to embedded bundle (Settings → App Updates UI & service). */
  otaRollback: 1,
};

/**
 * Returns true only when the named beta feature prop is explicitly set to `1`.
 * @param {keyof typeof BETA_FEATURES} feature
 * @returns {boolean}
 */
export const isBetaFeatureEnabled = (feature) => BETA_FEATURES[feature] === 1;
