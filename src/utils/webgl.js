// Shared WebGL capability probe for the lazy 3D pieces (hero lights, contact robot).
// The probe context is released at once, so it does not count against the browser's
// limit on live WebGL contexts (each real scene opens its own).
export function hasWebGL() {
  if (typeof window === 'undefined' || typeof window.WebGLRenderingContext === 'undefined') return false;
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return false;
    const lose = typeof gl.getExtension === 'function' ? gl.getExtension('WEBGL_lose_context') : null;
    if (lose) lose.loseContext();
    return true;
  } catch (e) {
    return false;
  }
}

export const saveData = () =>
  typeof navigator !== 'undefined' && !!(navigator.connection && navigator.connection.saveData);

// "#rrggbb" token from <html>'s computed style, or the fallback.
export const cssToken = (name, fallback) => {
  if (typeof window === 'undefined') return fallback;
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return /^#[0-9a-f]{6}$/i.test(v) ? v : fallback;
};
