// CT76.A3.Highrelief — relief_mesh.js: build a solid high-relief panel from a height map. © 2026 Michael Wahrman. All rights reserved.
// Reusable in any three.js page (classic script, global THREE):
//   const hm = await CT76Relief.decodeHeight(dataURLorURL)      -> { w, h, data: Float32Array 0..1, sum16 }
//   const hp = CT76Relief.process(hm, { step, blurPx, cutoff, gamma })  -> { w, h, data }
//   const mask = CT76Relief.cutMask(rgba, hp.w, hp.h, { mode, key, tol, outside, trim, specks })  -> Uint8Array (nx-1)*(ny-1), 1 = keep   (A3)
//   const g  = CT76Relief.buildPanel(THREE, hp, { widthM, reliefM, slabM, frontMaterial, shellMaterial, mask }) -> THREE.Group
// Layout matches A1/A2: the panel lies in x/y, centred, its back at z = 0, the relief facing +z, the long side widthM metres;
// front z = slabM + reliefM * height.
// A3: with a mask, cells marked 0 are removed from front and back, and side walls close the new outline (also around holes),
// so a cut-out object is a closed solid. meshArrays() and groupFromArrays() use nothing outside themselves, so the
// exporter can paste their source into a saved .js file (Function.toString).
(function () {
  'use strict';

  // a height map packed as RGB PNG, R = high byte, G = low byte (see make_reliefs.py png_rg16)
  async function decodeHeight(src) {
    const blob = await (await fetch(src)).blob();
    const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(bmp, 0, 0);
    const px = ctx.getImageData(0, 0, c.width, c.height).data;
    const n = c.width * c.height, data = new Float32Array(n);
    let sum16 = 0;
    for (let i = 0; i < n; i++) { const v = px[4 * i] * 256 + px[4 * i + 1]; sum16 += v; data[i] = v / 65535; }
    return { w: c.width, h: c.height, data, sum16 };
  }

  // box-average down by an integer step
  function downsample(hm, step) {
    if (step <= 1) return hm;
    const w = Math.floor(hm.w / step), h = Math.floor(hm.h / step), out = new Float32Array(w * h), k = 1 / (step * step);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let s = 0;
      for (let j = 0; j < step; j++) { const row = (y * step + j) * hm.w + x * step; for (let i = 0; i < step; i++) s += hm.data[row + i]; }
      out[y * w + x] = s * k;
    }
    return { w, h, data: out };
  }

  // three box blurs of radius r ~ a Gaussian of sigma ~ r
  function boxPass(src, dst, w, h, r, horizontal) {
    const n = horizontal ? w : h, lines = horizontal ? h : w, inv = 1 / (2 * r + 1);
    for (let L = 0; L < lines; L++) {
      const at = horizontal ? (i) => L * w + i : (i) => i * w + L;
      let s = 0;
      for (let i = -r; i <= r; i++) s += src[at(Math.min(n - 1, Math.max(0, i)))];
      for (let i = 0; i < n; i++) {
        dst[at(i)] = s * inv;
        s += src[at(Math.min(n - 1, i + r + 1))] - src[at(Math.max(0, i - r))];
      }
    }
  }
  function blur(data, w, h, r) {
    if (r < 1) return data;
    let a = Float32Array.from(data), b = new Float32Array(data.length);
    for (let k = 0; k < 3; k++) { boxPass(a, b, w, h, r, true); boxPass(b, a, w, h, r, false); }
    return a;
  }

  // step: 1 = every pixel a vertex; blurPx: smoothing in source pixels; cutoff: heights below it become the flat
  // background; gamma > 1 flattens the low parts and lifts the high ones
  function process(hm, o) {
    const step = o.step || 1, d = downsample(hm, step);
    let a = blur(d.data, d.w, d.h, Math.round((o.blurPx || 0) / step));
    const c = o.cutoff || 0, g = o.gamma || 1, out = new Float32Array(a.length);
    for (let i = 0; i < a.length; i++) { let v = Math.max(0, (a[i] - c) / (1 - c)); out[i] = g === 1 ? v : Math.pow(v, g); }
    return { w: d.w, h: d.h, data: out };
  }

  // ---------------------------------------------------------------- cut-out (A3)
  // rgba: the picture resampled to the vertex grid (nx × ny, ImageData order, sRGB bytes).
  // o.mode 'black' | 'colour'; o.key [r,g,b] 0..255 (colour mode); o.tol 0..1:
  //   black: a cell is background when its brightest channel is below tol (0.10 = 26 of 255)
  //   colour: background when its RGB distance to the key is below tol * 441.7 (the longest RGB distance)
  // o.outside: only background connected to the picture's edge is cut (a black eye inside a skull stays)
  // o.trim: cells of the object's edge to cut away as well (removes a fringe of the background colour)
  // o.specks: pieces of the object smaller than this many cells are dropped
  // Returns Uint8Array of (nx-1)*(ny-1) cells, 1 = keep. A cell's colour is the mean of its four corner pixels.
  function cutMask(rgba, nx, ny, o) {
    const cw = nx - 1, ch = ny - 1, n = cw * ch, bg = new Uint8Array(n);
    const key = o.key || [0, 0, 0], tol = o.tol, mode = o.mode;
    const lim = tol * 441.673;
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
      let r = 0, g = 0, b = 0;
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const p = 4 * ((y + dy) * nx + x + dx); r += rgba[p]; g += rgba[p + 1]; b += rgba[p + 2]; }
      r /= 4; g /= 4; b /= 4;
      let hit;
      if (mode === 'black') hit = Math.max(r, g, b) < tol * 255;
      else hit = Math.hypot(r - key[0], g - key[1], b - key[2]) < lim;
      bg[y * cw + x] = hit ? 1 : 0;
    }
    let cut = bg;
    if (o.outside) {                                    // keep only the background that touches the picture's edge
      cut = new Uint8Array(n); const stack = [];
      const seed = (x, y) => { const i = y * cw + x; if (bg[i] && !cut[i]) { cut[i] = 1; stack.push(i); } };
      for (let x = 0; x < cw; x++) { seed(x, 0); seed(x, ch - 1); }
      for (let y = 0; y < ch; y++) { seed(0, y); seed(cw - 1, y); }
      while (stack.length) {
        const i = stack.pop(), x = i % cw, y = (i - x) / cw;
        if (x > 0) seed(x - 1, y); if (x < cw - 1) seed(x + 1, y); if (y > 0) seed(x, y - 1); if (y < ch - 1) seed(x, y + 1);
      }
    }
    for (let t = 0; t < (o.trim || 0); t++) {           // grow the cut by one cell (4-neighbours); the picture's own edge stays
      const next = Uint8Array.from(cut);
      for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
        const i = y * cw + x;
        if (!cut[i] && ((x > 0 && cut[i - 1]) || (x < cw - 1 && cut[i + 1]) || (y > 0 && cut[i - cw]) || (y < ch - 1 && cut[i + cw]))) next[i] = 1;
      }
      cut = next;
    }
    const keep = new Uint8Array(n);
    for (let i = 0; i < n; i++) keep[i] = cut[i] ? 0 : 1;
    if ((o.specks || 0) > 0) {                          // drop small pieces of the object
      const seen = new Uint8Array(n);
      for (let s = 0; s < n; s++) {
        if (!keep[s] || seen[s]) continue;
        const comp = [s], stack = [s]; seen[s] = 1;
        while (stack.length) {
          const i = stack.pop(), x = i % cw, y = (i - x) / cw;
          for (const j of [x > 0 ? i - 1 : -1, x < cw - 1 ? i + 1 : -1, y > 0 ? i - cw : -1, y < ch - 1 ? i + cw : -1]) {
            if (j >= 0 && keep[j] && !seen[j]) { seen[j] = 1; stack.push(j); comp.push(j); }
          }
        }
        if (comp.length < o.specks) for (const i of comp) keep[i] = 0;
      }
    }
    // two kept cells that touch only at a corner would make a solid pinched to a point (an edge shared by four walls,
    // no good for 3D printing): drop one of them, until none are left
    for (let again = true; again;) {
      again = false;
      for (let j = 1; j < ch; j++) for (let i = 1; i < cw; i++) {
        const a = keep[(j - 1) * cw + i - 1], b = keep[(j - 1) * cw + i], c = keep[j * cw + i - 1], d = keep[j * cw + i];
        if (a && d && !b && !c) { keep[j * cw + i] = 0; again = true; }
        else if (b && c && !a && !d) { keep[j * cw + i - 1] = 0; again = true; }
      }
    }
    return keep;
  }

  // ---------------------------------------------------------------- the mesh (pure: pasted into saved .js files)
  // hp: { w, h, data }, mask: Uint8Array (w-1)*(h-1) or null. o: { widthM, reliefM, slabM }.
  // front: vertices on the grid (position, normal, uv) and quads [a, c, d, b] counter-clockwise seen from +z, one per kept cell.
  // shell: side walls (flat normals, one quad per exposed cell edge, all the way round every cut-out outline) and the back at z = 0.
  //        With no mask the back is one quad; with a mask it is one quad per kept cell on the same grid, so the solid is watertight.
  function meshArrays(hp, mask, o) {
    const nx = hp.w, ny = hp.h, cw = nx - 1, ch = ny - 1, aspect = ch / cw;
    const W = aspect <= 1 ? o.widthM : o.widthM / aspect, H = W * aspect, slab = o.slabM, rel = o.reliefM;
    const dx = W / cw, dy = H / ch, nv = nx * ny;
    const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), uv = new Float32Array(nv * 2);
    const Z = (x, y) => slab + rel * hp.data[y * nx + x];
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
      const i = y * nx + x;
      pos[3 * i] = -W / 2 + x * dx; pos[3 * i + 1] = H / 2 - y * dy; pos[3 * i + 2] = Z(x, y);
      // central differences (one-sided at the edges); rows go down in y
      const x0 = Math.max(0, x - 1), x1 = Math.min(nx - 1, x + 1), y0 = Math.max(0, y - 1), y1 = Math.min(ny - 1, y + 1);
      const gx = (Z(x1, y) - Z(x0, y)) / ((x1 - x0) * dx), gy = -(Z(x, y1) - Z(x, y0)) / ((y1 - y0) * dy);
      const l = Math.hypot(gx, gy, 1);
      nrm[3 * i] = -gx / l; nrm[3 * i + 1] = -gy / l; nrm[3 * i + 2] = 1 / l;
      uv[2 * i] = x / cw; uv[2 * i + 1] = 1 - y / ch;
    }
    const keepCell = (x, y) => x >= 0 && y >= 0 && x < cw && y < ch && (!mask || mask[y * cw + x] === 1);
    let kept = 0;
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) if (keepCell(x, y)) kept++;
    const fq = new Uint32Array(kept * 4);
    let k = 0;
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
      if (!keepCell(x, y)) continue;
      const a = y * nx + x; fq[k++] = a; fq[k++] = a + nx; fq[k++] = a + nx + 1; fq[k++] = a + 1;
    }
    // shell. Walls: for each kept cell side whose neighbour is cut (or off the picture), a quad from the relief edge down to z = 0.
    const sp = [], sn = [], sq = [];
    const wall = (ax, ay, bx, by, nxx, nyy) => {          // a -> b are grid vertices, walked so the wall faces (nxx, nyy)
      const A = ay * nx + ax, B = by * nx + bx, base = sp.length / 3;
      sp.push(pos[3 * A], pos[3 * A + 1], pos[3 * A + 2], pos[3 * B], pos[3 * B + 1], pos[3 * B + 2],
        pos[3 * B], pos[3 * B + 1], 0, pos[3 * A], pos[3 * A + 1], 0);
      for (let t = 0; t < 4; t++) sn.push(nxx, nyy, 0);
      sq.push(base, base + 1, base + 2, base + 3);
    };
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
      if (!keepCell(x, y)) continue;
      if (!keepCell(x, y - 1)) wall(x, y, x + 1, y, 0, 1);            // top    (a -> b left to right, up)
      if (!keepCell(x, y + 1)) wall(x + 1, y + 1, x, y + 1, 0, -1);   // bottom
      if (!keepCell(x - 1, y)) wall(x, y + 1, x, y, -1, 0);           // left
      if (!keepCell(x + 1, y)) wall(x + 1, y, x + 1, y + 1, 1, 0);    // right
    }
    if (!mask) {
      const b = sp.length / 3;
      sp.push(-W / 2, H / 2, 0, W / 2, H / 2, 0, W / 2, -H / 2, 0, -W / 2, -H / 2, 0);
      for (let t = 0; t < 4; t++) sn.push(0, 0, -1);
      sq.push(b, b + 1, b + 2, b + 3);                    // top-left, top-right, bottom-right, bottom-left: faces -z
    } else {
      const b = sp.length / 3;                            // back vertices: the whole grid at z = 0
      for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { sp.push(pos[3 * (y * nx + x)], pos[3 * (y * nx + x) + 1], 0); sn.push(0, 0, -1); }
      for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
        if (!keepCell(x, y)) continue;
        const a = b + y * nx + x; sq.push(a, a + 1, a + nx + 1, a + nx);
      }
    }
    return { nx, ny, W, H, slab, rel, front: { pos, nrm, uv, quads: fq },
      shell: { pos: Float32Array.from(sp), nrm: Float32Array.from(sn), quads: Uint32Array.from(sq) },
      cells: kept, cutCells: cw * ch - kept };
  }

  // quads [a, b, c, d] -> triangles (a, b, d), (d, b, c) -- the same split for front and shell
  function quadsToTris(q) {
    const t = new Uint32Array(q.length / 4 * 6);
    for (let i = 0, j = 0; i < q.length; i += 4) {
      t[j++] = q[i]; t[j++] = q[i + 1]; t[j++] = q[i + 3]; t[j++] = q[i + 3]; t[j++] = q[i + 1]; t[j++] = q[i + 2];
    }
    return t;
  }

  function groupFromArrays(THREE, M, frontMaterial, shellMaterial) {
    const tris = (q) => {
      const t = new Uint32Array(q.length / 4 * 6);
      for (let i = 0, j = 0; i < q.length; i += 4) {
        t[j++] = q[i]; t[j++] = q[i + 1]; t[j++] = q[i + 3]; t[j++] = q[i + 3]; t[j++] = q[i + 1]; t[j++] = q[i + 2];
      }
      return t;
    };
    const front = new THREE.BufferGeometry();
    front.setAttribute('position', new THREE.BufferAttribute(M.front.pos, 3));
    front.setAttribute('normal', new THREE.BufferAttribute(M.front.nrm, 3));
    front.setAttribute('uv', new THREE.BufferAttribute(M.front.uv, 2));
    front.setIndex(new THREE.BufferAttribute(tris(M.front.quads), 1));
    const shell = new THREE.BufferGeometry();
    shell.setAttribute('position', new THREE.BufferAttribute(M.shell.pos, 3));
    shell.setAttribute('normal', new THREE.BufferAttribute(M.shell.nrm, 3));
    shell.setIndex(new THREE.BufferAttribute(tris(M.shell.quads), 1));
    const g = new THREE.Group();
    const mf = new THREE.Mesh(front, frontMaterial), ms = new THREE.Mesh(shell, shellMaterial);
    for (const m of [mf, ms]) { m.castShadow = true; m.receiveShadow = true; g.add(m); }
    g.userData = { front: mf, shell: ms, widthM: M.W, heightM: M.H, depthM: M.slab + M.rel,
      vertices: M.front.pos.length / 3 + M.shell.pos.length / 3, triangles: (M.front.quads.length + M.shell.quads.length) / 4 * 2 };
    return g;
  }

  function buildPanel(THREE, hp, o) {
    const M = meshArrays(hp, o.mask || null, o);
    const g = groupFromArrays(THREE, M, o.frontMaterial, o.shellMaterial);
    g.userData.arrays = M;
    const used = (n, q) => { const u = new Uint8Array(n); let c = 0; for (let i = 0; i < q.length; i++) if (!u[q[i]]) { u[q[i]] = 1; c++; } return c; };
    g.userData.vertices = used(M.front.pos.length / 3, M.front.quads) + used(M.shell.pos.length / 3, M.shell.quads);   // vertices a face uses (what a saved file holds)
    return g;
  }

  window.CT76Relief = { decodeHeight, downsample, blur, process, cutMask, meshArrays, quadsToTris, groupFromArrays, buildPanel };
})();
