export interface WebGLSupport {
  readonly webgl2: boolean;
  readonly webgl1: boolean;
  readonly renderer?: string;
  readonly vendor?: string;
  readonly maxTextureSize?: number;
}

/** 偵測瀏覽器 WebGL 能力；`createCanvas` 可注入以便測試。 */
export function detectWebGL(
  createCanvas: () => HTMLCanvasElement = () => document.createElement('canvas'),
): WebGLSupport {
  try {
    const canvas = createCanvas();
    const gl2 = canvas.getContext('webgl2');
    const gl = gl2 ?? canvas.getContext('webgl');
    if (!gl) return { webgl2: false, webgl1: false };

    const debug = gl.getExtension('WEBGL_debug_renderer_info');
    return {
      webgl2: gl2 !== null,
      webgl1: true,
      renderer: String(gl.getParameter(debug ? debug.UNMASKED_RENDERER_WEBGL : gl.RENDERER)),
      vendor: String(gl.getParameter(debug ? debug.UNMASKED_VENDOR_WEBGL : gl.VENDOR)),
      maxTextureSize: Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)),
    };
  } catch {
    return { webgl2: false, webgl1: false };
  }
}
