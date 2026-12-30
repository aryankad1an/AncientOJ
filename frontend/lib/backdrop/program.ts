/** Vertex and fragment shaders put together, or the reason they would not go. They are asked about only once all are on their way, so a browser can make them side by side. */
export function build(gl: WebGL2RenderingContext, ...pairs: readonly (readonly [vertex: string, fragment: string])[]): WebGLProgram[] {
  const programs = pairs.map((pair) => {
    const program = gl.createProgram();
    pair.forEach((source, i) => {
      const shader = gl.createShader(i ? gl.FRAGMENT_SHADER : gl.VERTEX_SHADER)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      // it goes when the program does
      gl.deleteShader(shader);
    });
    gl.linkProgram(program);
    return program;
  });
  for (const program of programs)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost())
      throw new Error(`backdrop: ${gl.getProgramInfoLog(program)}`);
  return programs;
}
