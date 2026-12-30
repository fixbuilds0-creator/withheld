import { useEffect, useRef, useState } from "react";
import { Row, Stack } from "./brand.tsx";

export type View = 0 | 1 | 2; // holder, examiner, public
export const ROWS: { dir: string; amount: string; produced: boolean }[] = [{ dir: "In", amount: "50,000", produced: true }, { dir: "Out", amount: "900", produced: false }, { dir: "Out", amount: "12,000", produced: true }, { dir: "Out", amount: "9,999", produced: false }, { dir: "Out", amount: "10,000", produced: true }];
export const LEFT_OUT = 2;
const COL = ["#ff5b2e", "#ffa3c7", "#8fd0ff", "#ffd45e", "#f1f5ea"], FIELD = "#07231d", FONT = "Host Grotesk Variable";
const covered = (i: number, view: View, omit: boolean) => (view === 2 ? !(omit && i === LEFT_OUT) : view === 1 && !ROWS[i]!.produced);

const FRAG = `precision highp float;uniform vec2 R;uniform sampler2D T;uniform vec4 P[5];uniform float F,L,Q;
vec3 s(vec2 q){return texture2D(T,q/R).rgb;}
void main(){vec2 q=vec2(gl_FragCoord.x,R.y-gl_FragCoord.y);vec3 c=s(q);
for(int i=0;i<5;i++){vec4 b=P[i];vec2 h=b.zw*.5;vec2 d=abs(q-b.xy-h)-h+Q;float e=length(max(d,0.))+min(max(d.x,d.y),0.)-Q;
 if(b.z>2.&&e<0.){float lx=q.x-b.x;float m=(floor(lx/F)+.5)*F;float t=(lx-m)/(F*.5);vec3 a=vec3(0.);float bend=t*(3.2+2.4*t*t);
  for(int k=-4;k<=4;k++){float f=float(k);vec2 o=vec2(b.x+m+bend*F*.42+f*F*.22,clamp(q.y+f*F*.30+t*F*.25,b.y+1.,b.y+b.w-1.));a+=vec3(s(o+vec2(F*.1,0.)).r,s(o).g,s(o-vec2(F*.1,0.)).b);}
  a/=9.;float hi=pow(max(0.,1.-abs(t-(L*1.3-.65))*1.5),3.);float ed=smoothstep(.72,1.,abs(t));
  c=mix(c,(a*1.08+vec3(.035,.055,.05)+hi*.13)*(1.-ed*.34)+smoothstep(-2.5,0.,e)*.2,smoothstep(0.,-1.2,e));}}
gl_FragColor=vec4(c,1.);}`;

/** Draws the five payments, then the glass over them. Behind the glass it draws the same rings whatever the amount, so neither size nor length can be read. */
function start(cv: HTMLCanvasElement, state: { view: View; omit: boolean }) {
  const gl = cv.getContext("webgl", { antialias: false }); const paper = document.createElement("canvas"); const x = paper.getContext("2d"); if (!gl || !x) return;
  const p = gl.createProgram(); for (const [type, src] of [[gl.VERTEX_SHADER, "attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}"], [gl.FRAGMENT_SHADER, FRAG]] as const) { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); }
  gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return; gl.useProgram(p);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); const at = gl.getAttribLocation(p, "a"); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR]] as const) gl.texParameteri(gl.TEXTURE_2D, k, v);
  const u = (n: string) => gl.getUniformLocation(p, n); const U = { R: u("R"), P: u("P"), F: u("F"), L: u("L"), Q: u("Q") };
  const still = matchMedia("(prefers-reduced-motion: reduce)"); const cov = [0, 0, 0, 0, 0]; let out = 0, light = 0.45, aim = 0.45, frame = 0;
  const draw = () => {
    frame = 0; const D = Math.min(devicePixelRatio || 1, 1.75), W = Math.round(cv.clientWidth * D), H = Math.round(cv.clientHeight * D); if (!W || !H) return;
    if (cv.width !== W || cv.height !== H) { cv.width = paper.width = W; cv.height = paper.height = H; gl.viewport(0, 0, W, H); }
    let moving = false; const to = (from: number, end: number, k: number) => { if (still.matches || Math.abs(end - from) < 0.0015) return end; moving = true; return from + (end - from) * k; };
    const gone = state.omit && state.view > 0; out = to(out, gone ? 1 : 0, 0.11); light = to(light, aim, 0.08);
    // The canvas runs to the edge of the window, and a little lower to fit the last comma. The numbers line up with the page margin.
    const right = (cv.parentElement!.clientWidth) * D, row = (cv.parentElement!.clientHeight * D) / 5, gap = 4 * D, round = Math.min(22 * D, row * 0.3);
    x.fillStyle = FIELD; x.fillRect(0, 0, W, H); let size = row * 1.08; const type = (s: number, w = 600) => { x.font = `${w} ${s}px "${FONT}"`; (x as any).letterSpacing = `${-s * 0.05}px`; }; type(size); const wide = x.measureText("50,000").width; if (wide > right * 0.98) { size *= (right * 0.98) / wide; type(size); }
    const panes: number[] = [];
    ROWS.forEach(({ amount }, i) => {
      const c = (cov[i] = to(cov[i]!, covered(i, state.view, state.omit) ? 1 : 0, 0.085 + i * 0.006)); const top = row * i, edge = right * (1 - c); panes.push(edge, top + gap, right - edge, row - gap * 2);
      x.save(); if (i === LEFT_OUT && out > 0) { x.beginPath(); x.rect(0, top, W, row); x.clip(); x.translate(out * W * 1.1, 0); }
      x.fillStyle = COL[i]!;
      if (c < 1) { x.save(); if (c > 0) { x.beginPath(); x.rect(0, top, edge, row); x.clip(); } x.textAlign = "right"; x.fillText(amount, right - size * 0.02, top + row / 2 + size * 0.355); x.restore(); }
      if (c > 0) { x.beginPath(); x.roundRect(edge + D, top + gap + D, Math.max(0, right - edge - 2 * D), row - gap * 2 - 2 * D, round); x.clip(); x.fillStyle = FIELD; x.fillRect(edge, top, right - edge, row); x.strokeStyle = COL[i]!; const w = row * 0.78; x.lineWidth = w * 0.24; for (let q = right - w / 2; q > edge - w; q -= w * 0.93) { x.beginPath(); x.ellipse(q, top + row / 2, w * 0.33, row * 0.36, 0, 0, 7); x.stroke(); } }
      x.restore();
      if (i === LEFT_OUT && out > 0.02) { x.save(); x.globalAlpha = out; x.strokeStyle = x.fillStyle = COL[0]!; x.lineWidth = 2.5 * D; x.setLineDash([9 * D, 8 * D]); x.beginPath(); x.roundRect(2 * D, top + gap + D, right - 4 * D, row - gap * 2 - 2 * D, round); x.stroke(); const s = Math.min(row * 0.32, 40 * D); type(s, 550); x.textAlign = "left"; x.fillText("Payment 3 is missing", s * 0.9, top + row / 2 + s * 0.35); x.restore(); }
    });
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, paper); gl.uniform2f(U.R, W, H); gl.uniform4fv(U.P, panes); gl.uniform1f(U.F, Math.max(14 * D, Math.min(26 * D, row * 0.2))); gl.uniform1f(U.L, light); gl.uniform1f(U.Q, round); gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (moving) wake();
  };
  const wake = () => { frame ||= requestAnimationFrame(draw); };
  const move = (e: PointerEvent) => { aim = e.clientX / innerWidth; if (scrollY < innerHeight) wake(); };
  const size = new ResizeObserver(wake); size.observe(cv); addEventListener("pointermove", move, { passive: true }); let live = true; document.fonts.load(`600 40px "${FONT}"`).then(() => { if (live) wake(); });
  return { wake, stop: () => { live = false; cancelAnimationFrame(frame); size.disconnect(); removeEventListener("pointermove", move); } };
}

export function Payments({ view, omit }: { view: View; omit: boolean }) {
  const cv = useRef<HTMLCanvasElement>(null); const state = useRef({ view: 0 as View, omit }); const run = useRef<ReturnType<typeof start>>(undefined); const [plain, setPlain] = useState(false);
  useEffect(() => { run.current = start(cv.current!, state.current); if (!run.current) setPlain(true); return () => run.current?.stop(); }, []);
  useEffect(() => { Object.assign(state.current, { view, omit }); run.current?.wake(); }, [view, omit]);
  const rows: Row[] = ROWS.map((r, i) => (omit && view && i === LEFT_OUT ? { state: "missing" } : covered(i, view, omit) ? { state: "glass" } : { state: "shown", amount: r.amount }));
  return <div className="payments">{plain ? <Stack rows={rows} /> : <canvas ref={cv} aria-hidden="true" />}</div>;
}
