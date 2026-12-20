/* ============================================================================
 * Charly 3D Skeletal Rig Runtime v2 (charly_rig.js)
 * Zero-dependency, 100% offline WebGL2 glTF 2.0 Skinned Mesh + 15-Morph Target
 * engine with:
 *   - 3 hot-swappable age-group shaders (storybook, toon, realistic)
 *   - Real-time 2-bone analytical canine leg IK (zero paw sliding!)
 *   - Smooth pose crossfading & time-scale / slow-mo gait inspector
 *   - Multi-bone secondary springs (ears, tail tip, bandana tails)
 *   - Saccadic eye life, smooth gaze tracking, blink-on-head-turn & double-blink
 *   - Natural happy canine panting (auto post-exertion or manual)
 *   - 5-viseme lip-sync driven by WebAudio AnalyserNode AND/OR text-to-viseme
 *     coarticulation (`speakText(text, durationMs)`)
 *
 * Works as browser global (`window.CharlyRig`) or CommonJS module.
 * Requires `CHARLY_ANIMS` (from charly_anims.js).
 * ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./charly_anims.js'));
  else root.CharlyRig = factory(root.CHARLY_ANIMS);
})(typeof self !== 'undefined' ? self : this, function (ANIMS) {
  'use strict';

  const DEG = Math.PI / 180;
  const MAX_JOINTS = 56;
  const MORPH_KEYS = [
    'blink_L', 'blink_R', 'happy_eyes', 'sleepy_eyes', 'wide_eyes',
    'mouth_A', 'mouth_E', 'mouth_O', 'mouth_mbp', 'mouth_F',
    'mouth_smile', 'mouth_yawn', 'mouth_surprised', 'mouth_sad', 'blush',
  ];

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  /* ---------------------------------------------------------------- Math */
  function mat4Identity(out = new Float32Array(16)) {
    out.fill(0);
    out[0] = out[5] = out[10] = out[15] = 1;
    return out;
  }
  function mat4Mul(out, a, b) {
    const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3];
    const a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
    const a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11];
    const a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];
    for (let i = 0; i < 4; i++) {
      const b0 = b[i * 4], b1 = b[i * 4 + 1], b2 = b[i * 4 + 2], b3 = b[i * 4 + 3];
      out[i * 4]     = a00 * b0 + a10 * b1 + a20 * b2 + a30 * b3;
      out[i * 4 + 1] = a01 * b0 + a11 * b1 + a21 * b2 + a31 * b3;
      out[i * 4 + 2] = a02 * b0 + a12 * b1 + a22 * b2 + a32 * b3;
      out[i * 4 + 3] = a03 * b0 + a13 * b1 + a23 * b2 + a33 * b3;
    }
    return out;
  }
  function mat4FromTRS(out, t, q, s) {
    const x = q[0], y = q[1], z = q[2], w = q[3];
    const x2 = x + x, y2 = y + y, z2 = z + z;
    const xx = x * x2, xy = x * y2, xz = x * z2;
    const yy = y * y2, yz = y * z2, zz = z * z2;
    const wx = w * x2, wy = w * y2, wz = w * z2;
    const sx = s[0], sy = s[1], sz = s[2];
    out[0] = (1 - (yy + zz)) * sx;
    out[1] = (xy + wz) * sx;
    out[2] = (xz - wy) * sx;
    out[3] = 0;
    out[4] = (xy - wz) * sy;
    out[5] = (1 - (xx + zz)) * sy;
    out[6] = (yz + wx) * sy;
    out[7] = 0;
    out[8] = (xz + wy) * sz;
    out[9] = (yz - wx) * sz;
    out[10] = (1 - (xx + yy)) * sz;
    out[11] = 0;
    out[12] = t[0];
    out[13] = t[1];
    out[14] = t[2];
    out[15] = 1;
    return out;
  }
  function mat4Perspective(out, fovRad, aspect, near, far) {
    const f = 1.0 / Math.tan(fovRad / 2);
    const nf = 1 / (near - far);
    out.fill(0);
    out[0] = f / aspect;
    out[5] = f;
    out[10] = (far + near) * nf;
    out[11] = -1;
    out[14] = 2 * far * near * nf;
    return out;
  }
  function mat4LookAt(out, eye, target, up) {
    let zx = eye[0] - target[0], zy = eye[1] - target[1], zz = eye[2] - target[2];
    let zl = Math.hypot(zx, zy, zz) || 1;
    zx /= zl; zy /= zl; zz /= zl;
    let xx = up[1] * zz - up[2] * zy;
    let xy = up[2] * zx - up[0] * zz;
    let xz = up[0] * zy - up[1] * zx;
    let xl = Math.hypot(xx, xy, xz) || 1;
    xx /= xl; xy /= xl; xz /= xl;
    const yx = zy * xz - zz * xy;
    const yy = zz * xx - zx * xz;
    const yz = zx * xy - zy * xx;
    out[0] = xx; out[1] = yx; out[2] = zx; out[3] = 0;
    out[4] = xy; out[5] = yy; out[6] = zy; out[7] = 0;
    out[8] = xz; out[9] = yz; out[10] = zz; out[11] = 0;
    out[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
    out[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
    out[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
    out[15] = 1;
    return out;
  }
  function quatMul(out, a, b) {
    const ax = a[0], ay = a[1], az = a[2], aw = a[3];
    const bx = b[0], by = b[1], bz = b[2], bw = b[3];
    out[0] = aw * bx + ax * bw + ay * bz - az * by;
    out[1] = aw * by - ax * bz + ay * bw + az * bx;
    out[2] = aw * bz + ax * by - ay * bx + az * bw;
    out[3] = aw * bw - ax * bx - ay * by - az * bz;
    return out;
  }
  function quatInv(out, q) {
    out[0] = -q[0]; out[1] = -q[1]; out[2] = -q[2]; out[3] = q[3];
    return out;
  }
  function quatFromEulerXYZ(out, rxDeg, ryDeg, rzDeg) {
    // True intrinsic XYZ (qX * qY * qZ) — exact match to charly_anims.js _qEulerXYZ / _qToEulerXYZ!
    const hx = (rxDeg * DEG) * 0.5, hy = (ryDeg * DEG) * 0.5, hz = (rzDeg * DEG) * 0.5;
    const cx = Math.cos(hx), sx = Math.sin(hx);
    const cy = Math.cos(hy), sy = Math.sin(hy);
    const cz = Math.cos(hz), sz = Math.sin(hz);
    out[0] = sx * cy * cz + cx * sy * sz;
    out[1] = cx * sy * cz - sx * cy * sz;
    out[2] = cx * cy * sz + sx * sy * cz;
    out[3] = cx * cy * cz - sx * sy * sz;
    return out;
  }
  function vec3TransformQuat(out, v, q) {
    const qx = q[0], qy = q[1], qz = q[2], qw = q[3];
    const vx = v[0], vy = v[1], vz = v[2];
    const tx = 2 * (qy * vz - qz * vy);
    const ty = 2 * (qz * vx - qx * vz);
    const tz = 2 * (qx * vy - qy * vx);
    out[0] = vx + qw * tx + (qy * tz - qz * ty);
    out[1] = vy + qw * ty + (qz * tx - qx * tz);
    out[2] = vz + qw * tz + (qx * ty - qy * tx);
    return out;
  }

  /* ---------------------------------------------------------------- Text-to-Viseme Compiler */
  /* Maps Dutch / English / German / Polish text cleanly to our 5 lip-sync visemes:
   *   A (mouth_A), E (mouth_E), O (mouth_O), M (mouth_mbp), F (mouth_F), _ (pause) */
  function compileTextVisemes(text, durationSec) {
    const raw = String(text || '').toLowerCase().replace(/[^a-zà-ÿ0-9\s,.!?'-]/g, '');
    const tokens = [];
    for (let i = 0; i < raw.length; i++) {
      const ch = raw[i];
      const next = raw[i + 1] || '';
      if (ch === ' ' || ch === '-') {
        tokens.push({ v: '_', w: 0.55 });
      } else if (ch === ',' || ch === ';' || ch === ':') {
        tokens.push({ v: '_', w: 1.4 });
      } else if (ch === '.' || ch === '!' || ch === '?') {
        tokens.push({ v: '_', w: 2.0 });
      } else if ('aáàâä'.includes(ch)) {
        tokens.push({ v: 'A', w: 1.35, open: 1.0 });
      } else if ('eéèêëiíìîïyý'.includes(ch)) {
        tokens.push({ v: 'E', w: 1.15, open: 0.72 });
      } else if ('oóòôöuúùûü'.includes(ch)) {
        tokens.push({ v: 'O', w: 1.25, open: 0.85 });
      } else if ('mbp'.includes(ch)) {
        tokens.push({ v: 'M', w: 0.75, open: 0.0 });
      } else if ('fv'.includes(ch) || (ch === 'w' && next !== ' ')) {
        tokens.push({ v: 'F', w: 0.75, open: 0.25 });
      } else if ('rlnstcdgkzjh'.includes(ch)) {
        // Light consonant transition (slightly open neutral)
        tokens.push({ v: 'E', w: 0.45, open: 0.30 });
      }
    }
    if (!tokens.length) return [];
    // Merge adjacent identical tokens slightly & normalize total weight to durationSec
    const merged = [];
    for (const tk of tokens) {
      const prev = merged[merged.length - 1];
      if (prev && prev.v === tk.v) {
        prev.w = Math.min(prev.w + tk.w * 0.45, 2.4);
      } else {
        merged.push(tk);
      }
    }
    const totalW = merged.reduce((s, x) => s + x.w, 0) || 1;
    const dur = durationSec != null ? Math.max(0.45, durationSec) : clamp(totalW * 0.085, 0.7, 9.0);
    let cursor = 0;
    return merged.map((tk) => {
      const len = (tk.w / totalW) * dur;
      const item = { v: tk.v, open: tk.open || 0, t0: cursor, t1: cursor + len };
      cursor += len;
      return item;
    });
  }

  /* ---------------------------------------------------------------- glTF 2.0 Binary (.glb) Parser */
  const COMP_SIZES = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
  const TYPE_COUNTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

  function readComp(dv, off, compType) {
    if (compType === 5126) return dv.getFloat32(off, true);
    if (compType === 5123) return dv.getUint16(off, true);
    if (compType === 5121) return dv.getUint8(off);
    if (compType === 5125) return dv.getUint32(off, true);
    if (compType === 5122) return dv.getInt16(off, true);
    if (compType === 5120) return dv.getInt8(off);
    return 0;
  }

  function readAccessor(gltf, bin, accIdx) {
    const acc = gltf.accessors[accIdx];
    const count = acc.count;
    const nComp = TYPE_COUNTS[acc.type];
    const cSize = COMP_SIZES[acc.componentType];
    const dv = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);

    let out;
    if (acc.bufferView != null) {
      const bv = gltf.bufferViews[acc.bufferView];
      const stride = bv.byteStride || (nComp * cSize);
      const base = (bv.byteOffset || 0) + (acc.byteOffset || 0);
      if (!acc.sparse && acc.componentType === 5126 && stride === nComp * 4 && (bin.byteOffset + base) % 4 === 0) {
        return new Float32Array(bin.buffer, bin.byteOffset + base, count * nComp);
      }
      out = acc.componentType === 5126 ? new Float32Array(count * nComp)
        : (acc.componentType === 5125 ? new Uint32Array(count * nComp) : new Uint16Array(count * nComp));
      for (let i = 0; i < count; i++) {
        const row = base + i * stride;
        for (let c = 0; c < nComp; c++) {
          out[i * nComp + c] = readComp(dv, row + c * cSize, acc.componentType);
        }
      }
    } else {
      // glTF 2.0: omitted bufferView initializes accessor elements to all zeros (used for sparse morph targets)
      out = acc.componentType === 5126 ? new Float32Array(count * nComp)
        : (acc.componentType === 5125 ? new Uint32Array(count * nComp) : new Uint16Array(count * nComp));
    }

    // Apply glTF 2.0 sparse overrides if present
    if (acc.sparse && acc.sparse.count > 0) {
      const sp = acc.sparse;
      const ibv = gltf.bufferViews[sp.indices.bufferView];
      const iBase = (ibv.byteOffset || 0) + (sp.indices.byteOffset || 0);
      const iComp = sp.indices.componentType;
      const iSize = COMP_SIZES[iComp];
      const vbv = gltf.bufferViews[sp.values.bufferView];
      const vBase = (vbv.byteOffset || 0) + (sp.values.byteOffset || 0);
      const vStride = vbv.byteStride || (nComp * cSize);
      for (let k = 0; k < sp.count; k++) {
        const idx = readComp(dv, iBase + k * iSize, iComp);
        const vRow = vBase + k * vStride;
        for (let c = 0; c < nComp; c++) {
          out[idx * nComp + c] = readComp(dv, vRow + c * cSize, acc.componentType);
        }
      }
    }
    return out;
  }

  function decodeImageFromBuffer(bytes, mime) {
    return new Promise((resolve, reject) => {
      const blob = new Blob([bytes], { type: mime || 'image/png' });
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = (e) => { URL.revokeObjectURL(url); reject(e); };
      img.src = url;
    });
  }

  const parsedCache = new Map();

  async function loadGLB(url) {
    if (parsedCache.has(url)) return parsedCache.get(url);
    const prom = (async () => {
      const resp = await fetch(url);
      if (!resp.ok) throw new Error(`CharlyRig: failed to load ${url} (${resp.status})`);
      const ab = await resp.arrayBuffer();
      const dv = new DataView(ab);
      if (dv.getUint32(0, true) !== 0x46546C67) throw new Error('Invalid GLB header');
      let off = 12, gltf = null, bin = null;
      while (off < ab.byteLength) {
        const len = dv.getUint32(off, true);
        const type = dv.getUint32(off + 4, true);
        if (type === 0x4E4F534A) {
          gltf = JSON.parse(new TextDecoder().decode(new Uint8Array(ab, off + 8, len)));
        } else if (type === 0x004E4942) {
          bin = new Uint8Array(ab, off + 8, len);
        }
        off += 8 + len;
      }
      if (!gltf || !bin) throw new Error('Incomplete GLB chunks');

      const images = await Promise.all((gltf.images || []).map((im) => {
        const bv = gltf.bufferViews[im.bufferView];
        const slice = bin.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength);
        return decodeImageFromBuffer(slice, im.mimeType);
      }));

      const materials = (gltf.materials || []).map((m) => {
        const pbr = m.pbrMetallicRoughness || {};
        const col = pbr.baseColorFactor || [1, 1, 1, 1];
        const texInfo = pbr.baseColorTexture;
        const imgIdx = texInfo != null && gltf.textures ? gltf.textures[texInfo.index].source : -1;
        return {
          name: m.name || 'Mat',
          color: new Float32Array(col),
          roughness: pbr.roughnessFactor != null ? pbr.roughnessFactor : 0.72,
          imageIdx: imgIdx,
          noOutline: /Mat_Eye$|Mat_EyeIris|Mat_EyeShine|Mat_EyelidLine|Mat_Blush|Mat_MouthDark|Mat_LipBlack|Mat_Tongue|Mat_Gum|Mat_PawPad|Mat_Brow|Mat_TranslucentShell/.test(m.name || ''),
          unlitBright: /Mat_Eye$|Mat_EyeShine/.test(m.name || ''),
          glossyNose: /Mat_Nose|Mat_LipBlack|Mat_EyeDark|Mat_EyeIris|Mat_ToothEnamel|Mat_Tongue|Mat_Gum/.test(m.name || ''),
          isFur: /Mat_Coat|Mat_EarInner|Mat_InnerEar/.test(m.name || ''),
          isShell: /Mat_TranslucentShell/i.test(m.name || ''),
          doubleSided: /Mat_MouthDark|Mat_LipBlack/i.test(m.name || ''),
        };
      });

      const nodes = (gltf.nodes || []).map((n, idx) => ({
        idx,
        name: n.name || `Node_${idx}`,
        parent: -1,
        children: n.children || [],
        mesh: n.mesh != null ? n.mesh : -1,
        skin: n.skin != null ? n.skin : -1,
        t: new Float32Array(n.translation || [0, 0, 0]),
        r: new Float32Array(n.rotation || [0, 0, 0, 1]),
        s: new Float32Array(n.scale || [1, 1, 1]),
        restWorldQ: new Float32Array([0, 0, 0, 1]),
        restWorldQInv: new Float32Array([0, 0, 0, 1]),
        restParentWorldQInv: new Float32Array([0, 0, 0, 1]),
        restWorldPos: [0, 0, 0],
      }));
      for (const n of nodes) for (const c of n.children) nodes[c].parent = n.idx;

      // Compute topological order, rest world quaternions & exact rest world positions (for 2-bone IK!)
      const order = [];
      const restMats = nodes.map(() => mat4Identity());
      const tmpLocal = mat4Identity();
      const roots = nodes.filter((n) => n.parent < 0);
      const visit = (n, parentQ, parentMat) => {
        order.push(n.idx);
        quatInv(n.restParentWorldQInv, parentQ);
        quatMul(n.restWorldQ, parentQ, n.r);
        quatInv(n.restWorldQInv, n.restWorldQ);
        mat4FromTRS(tmpLocal, n.t, n.r, n.s);
        if (parentMat) mat4Mul(restMats[n.idx], parentMat, tmpLocal);
        else restMats[n.idx].set(tmpLocal);
        n.restWorldPos = [restMats[n.idx][12], restMats[n.idx][13], restMats[n.idx][14]];
        for (const c of n.children) visit(nodes[c], n.restWorldQ, restMats[n.idx]);
      };
      const idQ = new Float32Array([0, 0, 0, 1]);
      for (const r of roots) visit(r, idQ, null);

      const nameToNode = new Map();
      for (const n of nodes) nameToNode.set(n.name, n);

      // Extract exact 2-bone analytical leg IK geometry + spine chain directly from this .glb's skeleton!
      const posOf = (bn) => (nameToNode.get(bn) ? nameToNode.get(bn).restWorldPos : [0, 0, 0]);
      const ikGeom = {
        hips: posOf('Hips'),
        spine0: posOf('Spine0'),
        spine1: posOf('Spine1'),
        chest: posOf('Chest'),
        FL: { shoulder: posOf('Shoulder_L'), top: posOf('UpperArm_L'), mid: posOf('ForeArm_L'), low: posOf('Wrist_L'), paw: posOf('Paw_L'), isFront: true },
        FR: { shoulder: posOf('Shoulder_R'), top: posOf('UpperArm_R'), mid: posOf('ForeArm_R'), low: posOf('Wrist_R'), paw: posOf('Paw_R'), isFront: true },
        HL: { top: posOf('Thigh_L'), mid: posOf('Shin_L'), low: posOf('Hock_L'), paw: posOf('HindPaw_L'), isFront: false },
        HR: { top: posOf('Thigh_R'), mid: posOf('Shin_R'), low: posOf('Hock_R'), paw: posOf('HindPaw_R'), isFront: false },
      };

      const skin = gltf.skins && gltf.skins[0];
      const joints = skin ? skin.joints : [];
      const ibmData = skin ? readAccessor(gltf, bin, skin.inverseBindMatrices) : new Float32Array(0);
      const ibms = [];
      for (let i = 0; i < joints.length; i++) {
        ibms.push(new Float32Array(ibmData.buffer, ibmData.byteOffset + i * 64, 16));
      }

      const meshes = (gltf.meshes || []).map((m, mi) => {
        const targetNames = (m.extras && m.extras.targetNames) || [];
        const prims = m.primitives.map((p) => {
          const pos = new Float32Array(readAccessor(gltf, bin, p.attributes.POSITION));
          const norm = p.attributes.NORMAL != null ? new Float32Array(readAccessor(gltf, bin, p.attributes.NORMAL)) : new Float32Array(pos.length);
          const uv = p.attributes.TEXCOORD_0 != null ? new Float32Array(readAccessor(gltf, bin, p.attributes.TEXCOORD_0)) : new Float32Array((pos.length / 3) * 2);
          const jRaw = p.attributes.JOINTS_0 != null ? readAccessor(gltf, bin, p.attributes.JOINTS_0) : new Uint16Array((pos.length / 3) * 4);
          const wRaw = p.attributes.WEIGHTS_0 != null ? readAccessor(gltf, bin, p.attributes.WEIGHTS_0) : new Float32Array((pos.length / 3) * 4);
          const jointsF = new Float32Array(jRaw.length);
          for (let i = 0; i < jRaw.length; i++) jointsF[i] = jRaw[i];
          const weightsF = new Float32Array(wRaw.length);
          for (let i = 0; i < wRaw.length; i++) weightsF[i] = wRaw[i];
          const vCount = pos.length / 3;
          const furFlex = new Float32Array(vCount * 4);
          if (p.attributes.COLOR_0 != null) {
            const cAcc = gltf.accessors[p.attributes.COLOR_0];
            const cRaw = readAccessor(gltf, bin, p.attributes.COLOR_0);
            const cComp = TYPE_COUNTS[cAcc.type] || 4;
            const cNorm = cAcc.componentType === 5121 ? (1 / 255) : (cAcc.componentType === 5123 ? (1 / 65535) : 1.0);
            for (let vi = 0; vi < vCount; vi++) {
              furFlex[vi * 4 + 0] = (cRaw[vi * cComp + 0] || 0) * cNorm;
              furFlex[vi * 4 + 1] = (cRaw[vi * cComp + 1] || 0) * cNorm;
              furFlex[vi * 4 + 2] = (cRaw[vi * cComp + 2] || 0) * cNorm;
              furFlex[vi * 4 + 3] = cComp >= 4 ? (cRaw[vi * cComp + 3] || 0) * cNorm : 1.0;
            }
          } else {
            for (let vi = 0; vi < vCount; vi++) furFlex[vi * 4 + 3] = 1.0;
          }
          const indices = readAccessor(gltf, bin, p.indices);

          const morphs = {};
          if (p.targets && targetNames.length) {
            for (let ti = 0; ti < p.targets.length; ti++) {
              const tName = targetNames[ti];
              if (!tName || p.targets[ti].POSITION == null) continue;
              const dPos = readAccessor(gltf, bin, p.targets[ti].POSITION);
              const idxList = [], deltaList = [];
              for (let vi = 0; vi < pos.length / 3; vi++) {
                const dx = dPos[vi * 3], dy = dPos[vi * 3 + 1], dz = dPos[vi * 3 + 2];
                if (Math.abs(dx) + Math.abs(dy) + Math.abs(dz) > 1e-5) {
                  idxList.push(vi);
                  deltaList.push(dx, dy, dz);
                }
              }
              if (idxList.length) {
                morphs[tName] = { idx: new Uint32Array(idxList), delta: new Float32Array(deltaList) };
              }
            }
          }
          return {
            matIdx: p.material != null ? p.material : 0,
            pos, norm, uv, joints: jointsF, weights: weightsF, furFlex, indices,
            morphs,
            hasMorphs: Object.keys(morphs).length > 0,
          };
        });
        return {
          idx: mi,
          name: m.name || `Mesh_${mi}`,
          isProp: /Pencil/i.test(m.name || ''),
          prims,
        };
      });

      return { images, materials, nodes, order, nameToNode, joints, ibms, meshes, ikGeom };
    })();
    parsedCache.set(url, prom);
    prom.catch(() => parsedCache.delete(url));
    return prom;
  }

  /* ---------------------------------------------------------------- Shaders */
  const VS_SRC = `#version 300 es
    precision highp float;
    layout(location=0) in vec3 aPos;
    layout(location=1) in vec3 aNorm;
    layout(location=2) in vec2 aUV;
    layout(location=3) in vec4 aJoints;
    layout(location=4) in vec4 aWeights;
    layout(location=5) in vec4 aFurFlex;

    uniform mat4 uViewProj;
    uniform mat4 uModel;
    uniform mat4 uJoints[${MAX_JOINTS}];
    uniform float uOutlineWidth;
    uniform vec3 uFurInertia;
    uniform float uFurShake;
    uniform float uFurFlutter;
    uniform float uFurTime;

    out vec3 vWorldPos;
    out vec3 vWorldNorm;
    out vec2 vUV;
    out float vSkyVis;

    void main() {
      mat4 skinM =
        aWeights.x * uJoints[int(aJoints.x)] +
        aWeights.y * uJoints[int(aJoints.y)] +
        aWeights.z * uJoints[int(aJoints.z)] +
        aWeights.w * uJoints[int(aJoints.w)];
      vec4 skinnedPos = skinM * vec4(aPos, 1.0);
      vec3 skinnedNorm = normalize(mat3(skinM) * aNorm);

      vec4 worldPos = uModel * skinnedPos;
      vec3 worldNorm = normalize(mat3(uModel) * skinnedNorm);

      // Real-time 60fps pure-gravity & movement-driven fur physics on ALL protruding tufts:
      //   - Gravity pulls STRICTLY straight downward (0, -1, 0) at all times — NEVER flares tufts sideways!
      //   - Stationary poses (Stand, Sit, resting Sleep) have ZERO random left-right flutter!
      //   - Running, walking, jumping, sitting up & shaking drive crisp fluid inertial follow-through!
      float flex = aFurFlex.r;
      if (flex > 0.005) {
        float phase = aFurFlex.g * 6.2831853;
        float lenSc = 0.42 + 0.58 * aFurFlex.b;
        float amp = pow(flex, 1.48) * lenSc;

        // 1) Pure vertical downward gravity (0, -1, 0) — zero horizontal/sideways flare!
        //    Hanging mane/chest/side/belly/breech/tail tufts drop straight down (-44mm max);
        //    upward-facing dorsal back/withers tips settle gently flush downward (-15mm) onto the coat!
        float upFace = smoothstep(0.25, 0.85, worldNorm.y);
        float gravDrop = mix(0.044, 0.015, upFace);
        vec3 gravDisp = vec3(0.0, -gravDrop, 0.0);

        // 2) Movement-only ripple: STRICTLY 0.000 when Charly is stationary!
        //    When moving, ripples strictly along stride/wind (vertical + fore-aft), almost zero lateral X sway!
        vec3 flutter = vec3(0.0);
        if (uFurFlutter > 0.002) {
          float waveY = cos(uFurTime * 5.2 + phase * 1.37 + worldPos.z * 5.0);
          float waveZ = sin(uFurTime * 6.0 + phase + worldPos.y * 4.8 - worldPos.z * 4.2);
          float waveX = sin(uFurTime * 4.8 + phase * 0.83 + worldPos.y * 4.0) * 0.12;
          flutter = vec3(waveX, waveY * 0.72, waveZ) * (uFurFlutter * 0.0135);
        }

        // 3) Combine pure downward gravity + movement inertia (wind drag + stride/sit-up lag) + shake whip!
        vec3 radial = normalize(vec3(worldNorm.x, worldNorm.y * 0.25, worldNorm.z) + vec3(0.0, 0.001, 0.0));
        vec3 disp = (gravDisp + uFurInertia + flutter + radial * uFurShake) * amp;

        // Keep top-of-back downward travel bounded cleanly to tuft thickness without EVER pushing sideways!
        float maxDown = mix(0.072, 0.022, upFace) * amp;
        if (disp.y < -maxDown) disp.y = -maxDown;

        float dLen = length(disp);
        float maxD = 0.084 * amp;
        if (dLen > maxD) disp *= (maxD / dLen);
        worldPos.xyz += disp;
        worldNorm = normalize(worldNorm + disp * 2.2);
      }

      if (uOutlineWidth > 0.0) {
        worldPos.xyz += worldNorm * uOutlineWidth;
      }

      // Physical ground-plane contact flattening at Y = 0.000:
      // soft paw soles, hind hocks & sitting butt fur compress flat on the floor with zero penetration!
      if (worldPos.y < 0.0) {
        worldPos.y = 0.0;
      }

      vWorldPos = worldPos.xyz;
      vWorldNorm = worldNorm;
      vUV = aUV;
      vSkyVis = aFurFlex.a;
      gl_Position = uViewProj * worldPos;
    }
  `;

  const FS_SRC = `#version 300 es
    precision highp float;
    in vec3 vWorldPos;
    in vec3 vWorldNorm;
    in vec2 vUV;
    in float vSkyVis;

    uniform vec4 uBaseColor;
    uniform sampler2D uTex;
    uniform int uHasTex;
    uniform int uStyleMode;   // 0 = storybook, 1 = toon, 2 = realistic
    uniform int uOutlinePass; // 1 = warm chocolate ink outline
    uniform int uUnlitBright; // 1 = glossy eye catchlights stay bright
    uniform int uGlossyNose;  // 1 = black nose specular highlight
    uniform int uIsFur;       // 1 = soft fur tinting / velvet sheen
    uniform int uShellPass;   // 1 = TurboSquid Fresnel translucent glass/skin shell
    uniform float uShellOpacity;
    uniform vec3 uCamPos;
    uniform vec3 uOutlineColor;

    out vec4 fragColor;

    float hash3(vec3 p) {
      p = fract(p * 0.3183099 + 0.1);
      p *= 17.0;
      return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
    }

    void main() {
      if (uOutlinePass == 1) {
        fragColor = vec4(uOutlineColor, 1.0);
        return;
      }

      vec3 base = uBaseColor.rgb;
      if (uHasTex == 1) {
        base *= texture(uTex, vUV).rgb;
      }

      vec3 N = normalize(vWorldNorm);
      if (!gl_FrontFacing) N = -N;
      vec3 V = normalize(uCamPos - vWorldPos);
      vec3 L = normalize(vec3(0.45, 0.72, 0.68));
      vec3 H = normalize(L + V);
      float ndl = dot(N, L);
      float ndv = max(0.0, dot(N, V));
      float rim = pow(1.0 - ndv, 2.5);

      if (uShellPass == 1) {
        // TurboSquid #2422432 Cinema 4D Studio Acrylic / Translucent Glass Skin Shader:
        // Crisp refractive contour darkening + dual studio softbox specular reflections!
        float wrap = max(0.0, (ndl + 0.35) / 1.35);
        vec3 L2 = normalize(vec3(-0.65, 0.55, -0.45));
        vec3 H2 = normalize(L2 + V);
        float spec1 = pow(max(0.0, dot(N, H)), 48.0) * 0.78;
        float spec2 = pow(max(0.0, dot(N, H2)), 26.0) * 0.36;
        float fresnel = pow(1.0 - ndv, 2.0);
        // Subtle cool-silver refraction contour on edges + bright pearlescent specular highlights
        vec3 glassTint = mix(vec3(0.56, 0.59, 0.63), vec3(0.92, 0.93, 0.95), wrap * 0.72 + (N.y * 0.5 + 0.5) * 0.28);
        vec3 colShell = mix(glassTint, vec3(0.46, 0.50, 0.55), fresnel * 0.55) + vec3(spec1 + spec2);
        colShell = clamp(colShell, 0.0, 1.0);
        float fresnelAlpha = clamp(uShellOpacity * (0.24 + 1.65 * fresnel + (spec1 + spec2) * 0.65), 0.0, 0.94);
        float alpha = mix(fresnelAlpha, 1.0, smoothstep(0.76, 1.0, uShellOpacity));
        fragColor = vec4(colShell * alpha, alpha);
        return;
      }

      vec3 col = base;

      if (uUnlitBright == 1) {
        float soft = 0.88 + 0.14 * max(0.0, ndl);
        col = base * soft + vec3(0.12) * pow(max(0.0, dot(N, H)), 30.0);
      } else if (uStyleMode == 0) {
        // STYLE 0: STORYBOOK PUPPY (warm ivory + soft peach storybook shadows + gentle rim glow!)
        float band = smoothstep(-0.18, 0.16, ndl);
        vec3 shadowTint = uIsFur == 1 ? vec3(0.955, 0.865, 0.770) : vec3(0.78, 0.68, 0.64);
        vec3 litTint = vec3(1.03, 1.015, 0.995);
        col = base * mix(shadowTint, litTint, band);
        if (uIsFur == 1) {
          float upGrad = smoothstep(-0.6, 0.6, N.y);
          col *= mix(vec3(0.985, 0.940, 0.885), vec3(1.0, 1.0, 1.0), upGrad);
          col += vec3(0.05, 0.045, 0.035) * rim;
        }
        if (uGlossyNose == 1) {
          float spec = smoothstep(0.68, 0.86, dot(N, H));
          col += vec3(0.48, 0.48, 0.50) * spec;
        }
      } else if (uStyleMode == 1) {
        // STYLE 1: STYLIZED TOON 3D (crisp 3-band Pixar cel shading + warm rim!)
        float b1 = smoothstep(-0.22, -0.02, ndl);
        float b2 = smoothstep(0.32, 0.48, ndl);
        vec3 sDark = uIsFur == 1 ? vec3(0.84, 0.76, 0.69) : vec3(0.66, 0.58, 0.56);
        vec3 sMid  = uIsFur == 1 ? vec3(0.96, 0.93, 0.89) : vec3(0.90, 0.87, 0.85);
        vec3 sLit  = vec3(1.04, 1.02, 0.99);
        vec3 ramp = mix(mix(sDark, sMid, b1), sLit, b2);
        col = base * ramp + vec3(0.12, 0.11, 0.09) * rim * (0.4 + 0.6 * max(0.0, N.y));
        if (uGlossyNose == 1) {
          col += vec3(0.55) * pow(max(0.0, dot(N, H)), 24.0);
        }
      } else {
        // STYLE 2: PHOTOREALISTIC MAREMMA SHEEPDOG (luminous sunlit double-coat + wet black nose/lip/eye specular!)
        float wrap = max(0.0, (ndl + 0.56) / 1.56);
        vec3 L2 = normalize(vec3(-0.62, 0.42, -0.45));
        vec3 H2 = normalize(L2 + V);
        float texLum = dot(base, vec3(0.299, 0.587, 0.114));
        // Auto-separate white/ivory Maremma guard-hair fur from wet jet-black nose/eyeliner/lips on textured Mat_Coat!
        float furMask = uIsFur == 1 ? (uHasTex == 1 ? smoothstep(0.14, 0.34, texLum) : 1.0) : 0.0;
        float wetBlack = (uIsFur == 1 && uHasTex == 1) ? (1.0 - smoothstep(0.06, 0.22, texLum)) : 0.0;

        // Physical 3D BVH self-shadowing (vSkyVis from COLOR_0.a): softly shades deep armpits & undersides
        // (blocking blown-out specular/rim glow) while keeping bounced daylight high enough that white fur
        // on inner thighs and the curled tail underside stays soft ivory (NEVER charcoal black when lying down!).
        float skyAO = clamp(vSkyVis, 0.0, 1.0);
        float occRamp = smoothstep(0.0, 0.52, skyAO);
        float sunVis = mix(0.58, 1.0, occRamp);
        float cavAO = mix(0.93, 1.0, smoothstep(0.0, 0.48, skyAO));
        float rimVis = smoothstep(0.14, 0.48, skyAO);

        vec3 hemi = mix(vec3(0.80, 0.79, 0.76), vec3(0.99, 1.00, 1.03), (N.y * 0.5 + 0.5) * (0.58 + 0.42 * sunVis));
        vec3 sun  = vec3(1.05, 1.01, 0.96) * wrap * 0.60 * sunVis;
        vec3 fill = vec3(0.84, 0.90, 0.98) * max(0.0, (dot(N, L2) + 0.42) / 1.42) * 0.26 * (0.72 + 0.28 * sunVis);
        // Outdoor grass/sky bounce light illuminating downward-facing white fur (underside of tail & folded inner thighs!)
        vec3 bounce = vec3(0.86, 0.89, 0.85) * max(0.0, -N.y) * 0.36 * (0.68 + 0.32 * sunVis);
        // Subtle contact AO near floor plane Y = 0.000 so paws, hocks & sitting butt feel genuinely grounded
        float floorAO = mix(0.93, 1.0, smoothstep(0.0, 0.075, vWorldPos.y));
        col = base * (hemi * 0.56 + sun + fill + bounce) * floorAO * cavAO;

        if (furMask > 0.01) {
          // Luminous sunlit Maremma double-coat velvet sheen & warm backlit grazing fur rim (blocked inside armpits!)
          float velvet = pow(1.0 - ndv, 2.0) * (0.34 + 0.66 * wrap) * (0.06 + 0.94 * rimVis);
          float halo   = pow(1.0 - ndv, 3.8) * (0.35 + 0.65 * max(0.0, N.y * 0.5 + 0.5)) * (0.04 + 0.96 * rimVis);
          col += (vec3(0.095, 0.092, 0.084) * velvet + vec3(0.105, 0.102, 0.094) * halo) * furMask;
        }
        if (uIsFur == 0 && base.r > base.b * 1.25 && uGlossyNose == 1) {
          // Subtle warm subsurface translucency on wet pink tongue & gums
          col += vec3(0.14, 0.04, 0.03) * pow(1.0 - ndv, 1.8) * (0.5 + 0.5 * wrap);
        }
        float wetAmt = max(uGlossyNose == 1 ? 1.0 : 0.0, wetBlack * 0.88);
        if (wetAmt > 0.01) {
          // Dual-lobe wet cornea / moist black nose leather / glossy enamel & black lip rim Fresnel specular!
          float ndh1 = max(0.0, dot(N, H));
          float ndh2 = max(0.0, dot(N, H2));
          float specSharp = pow(ndh1, 88.0) * 0.82 + pow(ndh2, 52.0) * 0.26;
          float specBroad = pow(ndh1, 22.0) * 0.20;
          float fresWet   = pow(1.0 - ndv, 3.2) * 0.14;
          col += (vec3(1.0, 0.99, 0.97) * specSharp + vec3(0.88, 0.92, 0.98) * (specBroad + fresWet)) * wetAmt;
        }
        // Soft highlight shoulder prevents white fur from ever clipping into a flat #FFFFFF glowing patch!
        vec3 over = max(vec3(0.0), col - vec3(0.86));
        col = min(col, vec3(0.86)) + over / (vec3(1.0) + over * 4.5);
      }

      col = clamp(col, 0.0, 1.0);
      fragColor = vec4(col, 1.0);
    }
  `;

  function compileProgram(gl) {
    const comp = (type, src) => {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        throw new Error('CharlyRig shader error: ' + gl.getShaderInfoLog(sh));
      }
      return sh;
    };
    const prog = gl.createProgram();
    gl.attachShader(prog, comp(gl.VERTEX_SHADER, VS_SRC));
    gl.attachShader(prog, comp(gl.FRAGMENT_SHADER, FS_SRC));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error('CharlyRig link error: ' + gl.getProgramInfoLog(prog));
    }
    return {
      prog,
      uViewProj: gl.getUniformLocation(prog, 'uViewProj'),
      uModel: gl.getUniformLocation(prog, 'uModel'),
      uJoints: gl.getUniformLocation(prog, 'uJoints'),
      uOutlineWidth: gl.getUniformLocation(prog, 'uOutlineWidth'),
      uFurInertia: gl.getUniformLocation(prog, 'uFurInertia'),
      uFurShake: gl.getUniformLocation(prog, 'uFurShake'),
      uFurFlutter: gl.getUniformLocation(prog, 'uFurFlutter'),
      uFurTime: gl.getUniformLocation(prog, 'uFurTime'),
      uBaseColor: gl.getUniformLocation(prog, 'uBaseColor'),
      uTex: gl.getUniformLocation(prog, 'uTex'),
      uHasTex: gl.getUniformLocation(prog, 'uHasTex'),
      uStyleMode: gl.getUniformLocation(prog, 'uStyleMode'),
      uOutlinePass: gl.getUniformLocation(prog, 'uOutlinePass'),
      uUnlitBright: gl.getUniformLocation(prog, 'uUnlitBright'),
      uGlossyNose: gl.getUniformLocation(prog, 'uGlossyNose'),
      uIsFur: gl.getUniformLocation(prog, 'uIsFur'),
      uShellPass: gl.getUniformLocation(prog, 'uShellPass'),
      uShellOpacity: gl.getUniformLocation(prog, 'uShellOpacity'),
      uCamPos: gl.getUniformLocation(prog, 'uCamPos'),
      uOutlineColor: gl.getUniformLocation(prog, 'uOutlineColor'),
    };
  }

  const GROUND_VS_SRC = `#version 300 es
    precision highp float;
    layout(location=0) in vec3 aPos;
    uniform mat4 uViewProj;
    uniform mat4 uModel;
    out vec2 vLocalXZ;
    void main() {
      vLocalXZ = aPos.xz;
      gl_Position = uViewProj * uModel * vec4(aPos, 1.0);
    }
  `;

  const GROUND_FS_SRC = `#version 300 es
    precision highp float;
    in vec2 vLocalXZ;
    uniform float uScroll;
    uniform vec3 uGridColor;
    uniform float uShadowScale;
    out vec4 fragColor;
    void main() {
      float r = length(vLocalXZ);
      float fade = 1.0 - smoothstep(1.15, 2.75, r);
      if (fade <= 0.002) discard;

      // Exact ground-locked coordinates: as Charly moves forward (+Z), ground lines
      // scroll backward (-Z) at pose.groundSpeed so planted paws stay 100% stationary!
      vec2 g = vec2(vLocalXZ.x, vLocalXZ.y + uScroll);

      // 0.25m minor grid + 1.0m major grid (anti-aliased via screen-space derivatives)
      vec2 gMinor = g * 4.0;
      vec2 dMinor = abs(fract(gMinor - 0.5) - 0.5) / max(fwidth(gMinor), vec2(0.001));
      float minorLine = 1.0 - min(min(dMinor.x, dMinor.y), 1.0);

      vec2 dMajor = abs(fract(g - 0.5) - 0.5) / max(fwidth(g), vec2(0.001));
      float majorLine = 1.0 - min(min(dMajor.x, dMajor.y), 1.0);

      // Soft contact shadow directly underneath Charly at Y = 0
      vec2 sc = vLocalXZ / vec2(0.36 * uShadowScale, 0.62 * uShadowScale);
      float shadow = exp(-dot(sc, sc) * 2.1) * 0.28;

      float lineAlpha = (minorLine * 0.22 + majorLine * 0.42) * fade;
      float alpha = clamp(lineAlpha + shadow * fade, 0.0, 0.72);
      vec3 col = mix(vec3(0.05, 0.08, 0.06), uGridColor, clamp(lineAlpha / max(alpha, 0.001), 0.0, 1.0));
      fragColor = vec4(col * alpha, alpha);
    }
  `;

  function compileGroundProgram(gl) {
    const comp = (type, src) => {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        throw new Error('CharlyRig ground shader error: ' + gl.getShaderInfoLog(sh));
      }
      return sh;
    };
    const prog = gl.createProgram();
    gl.attachShader(prog, comp(gl.VERTEX_SHADER, GROUND_VS_SRC));
    gl.attachShader(prog, comp(gl.FRAGMENT_SHADER, GROUND_FS_SRC));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error('CharlyRig ground link error: ' + gl.getProgramInfoLog(prog));
    }
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    const S = 2.85, Y = -0.0008;
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
      -S, Y, -S,   S, Y, -S,   S, Y,  S,
      -S, Y, -S,   S, Y,  S,  -S, Y,  S,
    ]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    return {
      prog, vao, vbo,
      uViewProj: gl.getUniformLocation(prog, 'uViewProj'),
      uModel: gl.getUniformLocation(prog, 'uModel'),
      uScroll: gl.getUniformLocation(prog, 'uScroll'),
      uGridColor: gl.getUniformLocation(prog, 'uGridColor'),
      uShadowScale: gl.getUniformLocation(prog, 'uShadowScale'),
    };
  }

  /* ---------------------------------------------------------------- CharlyRig Class */
  class CharlyRig {
    constructor(canvas, opts = {}) {
      this.canvas = canvas;
      this.style = opts.style || 'storybook';
      this.styleMode = this.style === 'realistic' ? 2 : this.style === 'toon' ? 1 : 0;
      this.outlineColor = new Float32Array([0.353, 0.176, 0.047]); // warm #5a2d0c storybook brown
      this.bgAlpha = opts.transparent !== false ? 0 : 1;
      this.bgColor = opts.bgColor || [0.82, 0.92, 0.97];
      this.shellOpacity = opts.shellOpacity != null ? clamp(opts.shellOpacity, 0, 1) : 0.36;
      this.showGroundGrid = !!opts.showGroundGrid;
      this.gridColor = new Float32Array(opts.gridColor || [0.88, 0.96, 0.88]);
      this._groundScroll = 0;

      this.cam = {
        yaw: opts.cameraYaw != null ? opts.cameraYaw : 0,
        pitch: opts.cameraPitch != null ? opts.cameraPitch : 8,
        dist: opts.cameraDist != null ? opts.cameraDist : 2.38,
        targetX: opts.targetX != null ? opts.targetX : 0,
        targetY: opts.targetY != null ? opts.targetY : 0.62,
        targetZ: opts.targetZ != null ? opts.targetZ : 0,
        fov: opts.fov != null ? opts.fov : 34,
      };

      const gl = canvas.getContext('webgl2', {
        alpha: true, antialias: true, premultipliedAlpha: true,
        preserveDrawingBuffer: !!opts.preserveDrawingBuffer,
      });
      if (!gl) throw new Error('WebGL2 not available');
      this.gl = gl;
      this.shader = compileProgram(gl);
      this.groundShader = compileGroundProgram(gl);
      this.whiteTex = this._makeWhiteTex(gl);

      // Animation timeline state
      this.actionName = 'sit';
      this.actionVariant = 'square';
      this._variantCycle = {};
      this.actionTime = 0;
      this.actionOpts = { loop: true, variant: 'square' };
      this.timeScale = 1.0;
      this.prevPose = null;
      this.blendTime = 0;
      this.blendDur = 0.22;
      this.onComplete = null;
      this.holdLoop = false;
      this.wakingUp = false;

      // Procedural facial life: saccades, gaze, blink-on-turn, panting, lip-sync, overrides
      this.lookYaw = 0;
      this.lookPitch = 0;
      this._curLookYaw = 0;
      this._curLookPitch = 0;
      this._saccadeTimer = 1.2 + Math.random() * 1.4;
      this._saccadeYaw = 0;
      this._saccadePitch = 0;
      this._curSaccYaw = 0;
      this._curSaccPitch = 0;

      this.blinkTimer = 2.4 + Math.random() * 2.4;
      this.blinkVal = 0;
      this._doubleBlinkQueued = false;
      this._prevHeadYaw = 0;

      this.pantManual = false;
      this._pantCooldown = 0;
      this._pantPhase = 0;
      this._smoothJaw = 0;

      this.talking = false;
      this.talkPhase = 0;
      this.speechLevel = 0;
      this.speechVowels = [0, 0, 0]; // [A, E, O]
      this.externalSpeech = false;
      this._visemeTrack = null;
      this._visemeTime = 0;

      this.faceOverride = {
        headYaw: 0, headPitch: 0, headRoll: 0,
        earPerk: 0, jawOpen: 0, tongueOut: 0, morphs: {},
      };

      this.springs = {
        earL1: { p: 0, v: 0 }, earL2: { p: 0, v: 0 },
        earR1: { p: 0, v: 0 }, earR2: { p: 0, v: 0 },
        earPitch1: { p: 0, v: 0 }, earPitch2: { p: 0, v: 0 },
        flewL: { p: 0, v: 0 }, flewR: { p: 0, v: 0 }, flewPitch: { p: 0, v: 0 },
        tail: { p: 0, v: 0 }, bandana: { p: 0, v: 0 },
        furX: { p: 0, v: 0 }, furY: { p: 0, v: 0 }, furZ: { p: 0, v: 0 },
        furShake: { p: 0, v: 0 }, furFlutter: { p: 0, v: 0 },
        prevRootY: 0, prevHeadRoll: 0, prevHeadPitch: 0, prevYaw: 0, prevChestRoll: 0,
      };
      this._furTime = 0;
      this._furInertia = new Float32Array(3);
      this._furShakeVal = 0;
      this._furFlutterVal = 0;

      // Preallocated scratch buffers (zero GC churn at 60 fps)
      this.jointMats = new Float32Array(MAX_JOINTS * 16);
      for (let i = 0; i < MAX_JOINTS; i++) this.jointMats.set(mat4Identity(), i * 16);
      this.viewProj = mat4Identity();
      this.modelMat = mat4Identity();
      this.projMat = mat4Identity();
      this.viewMat = mat4Identity();
      this.camPos = new Float32Array(3);

      this.data = null;
      this.gpu = null;
      this.raf = 0;
      this.lastMs = 0;
      this.paused = false;
      this.destroyed = false;
      this.fps = 60;
      this._fpsAcc = 0;
      this._fpsFrames = 0;
      this.currentShadowScale = 1;

      if (opts.modelUrl) {
        this.ready = this.loadModel(opts.modelUrl).then(() => {
          if (opts.onReady) opts.onReady(this);
          return this;
        });
      } else {
        this.ready = Promise.resolve(this);
      }

      if (opts.autoStart !== false) this.start();
    }

    _makeWhiteTex(gl) {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
      return t;
    }

    async loadModel(url) {
      const data = await loadGLB(url);
      if (this.destroyed) return;
      this._disposeGPU();
      this.data = data;
      this.gpu = this._uploadGPU(data);
      this.worldMats = data.nodes.map(() => mat4Identity());
      this.localMats = data.nodes.map(() => mat4Identity());
      this.renderFrame(0);
    }

    _uploadGPU(data) {
      const gl = this.gl;
      const textures = data.images.map((img) => {
        const tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
        return tex;
      });

      const meshes = data.meshes.map((m) => ({
        isProp: m.isProp,
        prims: m.prims.map((p) => {
          const vao = gl.createVertexArray();
          gl.bindVertexArray(vao);

          const posBuf = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
          gl.bufferData(gl.ARRAY_BUFFER, p.pos, p.hasMorphs ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
          gl.enableVertexAttribArray(0);
          gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

          const normBuf = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
          gl.bufferData(gl.ARRAY_BUFFER, p.norm, gl.STATIC_DRAW);
          gl.enableVertexAttribArray(1);
          gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);

          const uvBuf = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
          gl.bufferData(gl.ARRAY_BUFFER, p.uv, gl.STATIC_DRAW);
          gl.enableVertexAttribArray(2);
          gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 0, 0);

          const jBuf = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, jBuf);
          gl.bufferData(gl.ARRAY_BUFFER, p.joints, gl.STATIC_DRAW);
          gl.enableVertexAttribArray(3);
          gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 0, 0);

          const wBuf = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, wBuf);
          gl.bufferData(gl.ARRAY_BUFFER, p.weights, gl.STATIC_DRAW);
          gl.enableVertexAttribArray(4);
          gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 0, 0);

          const cBuf = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, cBuf);
          gl.bufferData(gl.ARRAY_BUFFER, p.furFlex, gl.STATIC_DRAW);
          gl.enableVertexAttribArray(5);
          gl.vertexAttribPointer(5, 4, gl.FLOAT, false, 0, 0);

          const idxBuf = gl.createBuffer();
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
          gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, p.indices, gl.STATIC_DRAW);
          const idxType = p.indices instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;

          gl.bindVertexArray(null);
          return {
            vao, posBuf, normBuf, uvBuf, jBuf, wBuf, cBuf, idxBuf,
            idxCount: p.indices.length, idxType,
            matIdx: p.matIdx,
            basePos: p.pos,
            workPos: p.hasMorphs ? new Float32Array(p.pos) : null,
            morphs: p.morphs,
            lastMorphSig: '',
          };
        }),
      }));

      return { textures, meshes };
    }

    _disposeGPU() {
      if (!this.gpu) return;
      const gl = this.gl;
      for (const t of this.gpu.textures) gl.deleteTexture(t);
      for (const m of this.gpu.meshes) {
        for (const p of m.prims) {
          gl.deleteVertexArray(p.vao);
          gl.deleteBuffer(p.posBuf);
          gl.deleteBuffer(p.normBuf);
          gl.deleteBuffer(p.uvBuf);
          gl.deleteBuffer(p.jBuf);
          gl.deleteBuffer(p.wBuf);
          if (p.cBuf) gl.deleteBuffer(p.cBuf);
          gl.deleteBuffer(p.idxBuf);
        }
      }
      this.gpu = null;
    }

    setStyle(style) {
      this.style = style;
      this.styleMode = style === 'realistic' ? 2 : style === 'toon' ? 1 : 0;
    }

    setCamera(patch) { Object.assign(this.cam, patch); }
    setTimeScale(scale) { this.timeScale = clamp(Number(scale) || 1, 0.05, 3.0); }

    setLook(yawDeg, pitchDeg) {
      this.lookYaw = clamp(yawDeg || 0, -28, 28);
      this.lookPitch = clamp(pitchDeg || 0, -18, 18);
    }

    setPant(on) { this.pantManual = !!on; }

    setFaceOverride(patch = {}) {
      if (patch.headYaw != null) this.faceOverride.headYaw = clamp(patch.headYaw, -35, 35);
      if (patch.headPitch != null) this.faceOverride.headPitch = clamp(patch.headPitch, -25, 25);
      if (patch.headRoll != null) this.faceOverride.headRoll = clamp(patch.headRoll, -25, 25);
      if (patch.earPerk != null) this.faceOverride.earPerk = clamp(patch.earPerk, -30, 50);
      if (patch.jawOpen != null) this.faceOverride.jawOpen = clamp(patch.jawOpen, 0, 48);
      if (patch.tongueOut != null) this.faceOverride.tongueOut = clamp(patch.tongueOut, 0, 45);
      if (patch.morphs) Object.assign(this.faceOverride.morphs, patch.morphs);
    }

    clearFaceOverride() {
      this.faceOverride = { headYaw: 0, headPitch: 0, headRoll: 0, earPerk: 0, jawOpen: 0, tongueOut: 0, morphs: {} };
    }

    triggerBlink() {
      if (this.blinkVal <= 0) this.blinkVal = 0.001;
    }

    setTalking(on) {
      this.talking = !!on;
      if (!on && !this.externalSpeech) {
        this.speechLevel = 0;
        this.speechVowels[0] = this.speechVowels[1] = this.speechVowels[2] = 0;
      }
      if (!on) this._visemeTrack = null;
    }

    /* Schedule smooth coarticulated text-to-viseme lip-sync for any sentence! */
    speakText(text, durationMs) {
      const durSec = durationMs != null ? durationMs / 1000 : null;
      const track = compileTextVisemes(text, durSec);
      if (track.length) {
        this._visemeTrack = track;
        this._visemeTime = 0;
        this.talking = true;
      }
      return this;
    }

    stopSpeaking() {
      this._visemeTrack = null;
      this.talking = false;
      this.externalSpeech = false;
      this.speechLevel = 0;
    }

    /* Driven at 60 fps by WebAudio AnalyserNode (level 0..1, vowelWeights [A, E, O]) */
    setSpeech(level, a = 0.6, e = 0.3, o = 0.1) {
      this.externalSpeech = true;
      this.speechLevel = clamp(level, 0, 1);
      this.speechVowels[0] = a;
      this.speechVowels[1] = e;
      this.speechVowels[2] = o;
    }

    setAction(name, opts = {}) {
      const act = ANIMS.ACTIONS[name] ? name : 'sit';
      const def = ANIMS.ACTIONS[act];
      if (this.data) {
        this.prevPose = this._evaluateCurrentPose();
        this.blendTime = 0;
        this.blendDur = opts.blendMs != null ? opts.blendMs / 1000 : (act === 'jump' || act === 'bark' ? 0.12 : 0.24);
      }
      // Energetic actions trigger a natural cute happy-pant cool-down afterwards!
      if (/^(run|trot|jump|cheer|happy_spin|play_bow|tail_chase|dig)$/.test(this.actionName) && act === 'sit') {
        this._pantCooldown = 2.6;
      }
      let resolvedVar = null;
      if (def.variants && def.variants.length) {
        if (opts.variant != null && opts.variant !== 'auto') {
          resolvedVar = ANIMS.resolveVariant(def, opts.variant);
          const idx = def.variants.findIndex((x) => x.id === resolvedVar);
          if (idx >= 0) this._variantCycle[act] = idx;
        } else if (opts.cycleVariant) {
          const nextIdx = this._variantCycle[act] == null ? 0 : (this._variantCycle[act] + 1) % def.variants.length;
          this._variantCycle[act] = nextIdx;
          resolvedVar = def.variants[nextIdx].id;
        } else {
          resolvedVar = def.variants[0].id;
          this._variantCycle[act] = 0;
        }
      }
      this.actionName = act;
      this.actionVariant = resolvedVar;
      this.actionTime = opts.startTime || 0;
      this.actionOpts = {
        loop: opts.loop != null ? opts.loop : def.loop,
        continuous: !!opts.continuous,
        facingYaw: opts.facingYaw,
        variant: resolvedVar,
      };
      this.holdLoop = false;
      this.wakingUp = false;
      this.onComplete = opts.onComplete || null;
      return this;
    }

    wakeUp(nextAction = 'sit') {
      const def = ANIMS.ACTIONS[this.actionName];
      if (def && def.holdRange && this.holdLoop) {
        this.holdLoop = false;
        this.wakingUp = true;
        this.actionTime = def.holdRange[1];
        this.onComplete = () => this.setAction(nextAction);
      } else {
        this.setAction(nextAction);
      }
    }

    setPaused(p) { this.paused = !!p; }

    setStaticPose(name, time = 0, opts = {}) {
      this.paused = true;
      this.prevPose = null;
      const act = ANIMS.ACTIONS[name] ? name : 'sit';
      const def = ANIMS.ACTIONS[act];
      const resolvedVar = def.variants ? ANIMS.resolveVariant(def, opts.variant) : null;
      this.actionName = act;
      this.actionVariant = resolvedVar;
      this.actionTime = time;
      this.actionOpts = { loop: false, continuous: !!opts.continuous, facingYaw: opts.facingYaw, variant: resolvedVar };
      this.blinkVal = 0;
      this.renderFrame(0);
    }

    start() {
      if (this.raf || this.destroyed) return;
      this.lastMs = performance.now();
      const loop = (now) => {
        if (this.destroyed) return;
        this.raf = requestAnimationFrame(loop);
        const dt = Math.min(0.05, Math.max(0, (now - this.lastMs) / 1000));
        this.lastMs = now;
        this._fpsAcc += dt;
        this._fpsFrames++;
        if (this._fpsAcc >= 0.5) {
          this.fps = Math.round(this._fpsFrames / this._fpsAcc);
          this._fpsAcc = 0;
          this._fpsFrames = 0;
        }
        if (!this.paused && this.data) this.renderFrame(dt);
      };
      this.raf = requestAnimationFrame(loop);
    }

    stop() {
      if (this.raf) { cancelAnimationFrame(this.raf); this.raf = 0; }
    }

    destroy() {
      this.destroyed = true;
      this.stop();
      this._disposeGPU();
      if (this.groundShader) {
        this.gl.deleteVertexArray(this.groundShader.vao);
        this.gl.deleteBuffer(this.groundShader.vbo);
        this.gl.deleteProgram(this.groundShader.prog);
        this.groundShader = null;
      }
      if (this.whiteTex) this.gl.deleteTexture(this.whiteTex);
    }

    _evaluateCurrentPose() {
      const def = ANIMS.ACTIONS[this.actionName] || ANIMS.ACTIONS.sit;
      return def.evaluate(this.actionTime, this.actionOpts);
    }

    _stepSpring(sp, target, dt, k = 95, d = 11) {
      if (dt <= 0) return sp.p;
      const force = (target - sp.p) * k - sp.v * d;
      sp.v += force * dt;
      sp.p += sp.v * dt;
      return sp.p;
    }

    renderFrame(rawDt) {
      if (!this.data || !this.gpu) return;
      const def = ANIMS.ACTIONS[this.actionName] || ANIMS.ACTIONS.sit;
      const dt = rawDt * this.timeScale;

      // Advance timeline
      if (dt > 0) {
        this.actionTime += dt;
        if (def.holdRange && !this.wakingUp && !this.actionOpts.loop) {
          const [h0, h1] = def.holdRange;
          if (this.actionTime >= h1) {
            this.holdLoop = true;
            this.actionTime = h0 + ((this.actionTime - h0) % (h1 - h0));
          }
        } else if (this.actionOpts.loop || this.actionOpts.continuous) {
          const period = this.actionOpts.continuous && def.strideDuration ? def.strideDuration : def.duration;
          if (period > 0 && this.actionTime > 1000) this.actionTime %= period;
        } else if (this.actionTime >= def.duration) {
          const cb = this.onComplete;
          this.onComplete = null;
          if (cb) {
            cb(this);
          } else if (this.actionName !== 'sit') {
            this.setAction('sit', { loop: true, blendMs: 240 });
          } else {
            this.actionTime %= def.duration;
          }
        }
      }

      // Evaluate pose + smooth crossfade from previous pose (resolve any _ikBlend before blending!)
      let pose = this._evaluateCurrentPose();
      if (pose._ikBlend && this.data.ikGeom) ANIMS.applyPoseIK(pose, this.data.ikGeom);
      if (this.prevPose && this.blendDur > 0) {
        if (this.prevPose._ikBlend && this.data.ikGeom) ANIMS.applyPoseIK(this.prevPose, this.data.ikGeom);
        this.blendTime += rawDt;
        const u = Math.min(1, this.blendTime / this.blendDur);
        pose = ANIMS.blendPoses(this.prevPose, pose, u);
        if (u >= 1) this.prevPose = null;
      }

      const addR = (b, rx, ry, rz) => {
        if (!pose.rot[b]) pose.rot[b] = [rx, ry, rz];
        else { pose.rot[b][0] += rx; pose.rot[b][1] += ry; pose.rot[b][2] += rz; }
      };

      // Natural happy canine panting (ZERO chattering-teeth jaw wobble!):
      // A real Maremma holds its jaw steadily relaxed open (~17 deg) with only a tiny +/-0.9 deg breath heave
      // while the grooved tongue rests softly forward over the lower incisors and overhanging lip flaps flutter lightly!
      if (this._pantCooldown > 0 && rawDt > 0) this._pantCooldown = Math.max(0, this._pantCooldown - rawDt);
      const mouthBlocked = this.actionName === 'sleep' || this.actionName === 'oops' || this.actionName === 'think' || this.actionName === 'howl' || this.actionName === 'stretch';
      const pantAmt = mouthBlocked ? 0 : Math.max(pose.pant || 0, this.pantManual ? 0.92 : 0, Math.min(0.65, this._pantCooldown * 0.35));
      if (pantAmt > 0.12 && !this.talking && !(this.externalSpeech && this.speechLevel > 0.06)) {
        this._pantPhase += rawDt * 17.5; // ~2.8 Hz relaxed large-dog pant
        const pWave = 0.5 + 0.5 * Math.sin(this._pantPhase);
        const pantChest = -1.8 * pWave * pantAmt;
        pose.morph.mouth_smile = Math.max(pose.morph.mouth_smile || 0, (0.50 + 0.18 * pWave) * pantAmt);
        pose.morph.mouth_A = Math.max(pose.morph.mouth_A || 0, (0.24 + 0.12 * pWave) * pantAmt);
        addR('Jaw', (16.5 + 1.8 * pWave) * pantAmt, 0, 0);
        // Request solid-body tongue loll over the lower incisors (enforced collision-free below!)
        pose._tongueExt = Math.max(pose._tongueExt || 0, (0.68 + 0.22 * pWave) * pantAmt);
        addR('Flew_L', (-1.2 - 1.8 * pWave) * pantAmt, 0, (1.2 + 1.6 * pWave) * pantAmt);
        addR('Flew_R', (-1.2 - 1.8 * pWave) * pantAmt, 0, (-1.2 - 1.6 * pWave) * pantAmt);
        addR('Chest', pantChest, 0, 0);
        // Counter-pitch both shoulders so front limbs stay completely decoupled from ribcage!
        addR('Shoulder_L', -pantChest, 0, 0);
        addR('Shoulder_R', -pantChest, 0, 0);
      }

      // Solve real-time 2-bone analytical leg IK using THIS model's exact rest skeleton!
      if ((pose.ik || pose._ikBlend) && this.data.ikGeom) {
        ANIMS.applyPoseIK(pose, this.data.ikGeom);
      }

      // Advance velocity-matched 3D ground scroll (exact groundSpeed in m/s -> zero paw skating!)
      if (dt > 0 && pose.groundSpeed) {
        this._groundScroll = (this._groundScroll + pose.groundSpeed * dt) % 100.0;
      }

      // Multi-bone secondary springs (cascading floppy ear chain, bandana tails, tail tip!)
      const rootY = (pose.pos.Root && pose.pos.Root[1]) || 0;
      const headPitch = (pose.rot.Head && pose.rot.Head[0]) || 0;
      const headRoll = (pose.rot.Head && pose.rot.Head[2]) || 0;
      const curYaw = pose.yaw || 0;
      const chestPitch = ((pose.rot.Hips && pose.rot.Hips[0]) || 0) + ((pose.rot.Chest && pose.rot.Chest[0]) || 0);
      const chestRoll = (pose.rot.Chest && pose.rot.Chest[2]) || 0;
      const vy = rawDt > 1e-4 ? (rootY - this.springs.prevRootY) / rawDt : 0;
      const vPitch = rawDt > 1e-4 ? (headPitch - this.springs.prevHeadPitch) / rawDt : 0;
      const vRoll = rawDt > 1e-4 ? (headRoll - this.springs.prevHeadRoll) / rawDt : 0;
      const vYaw = rawDt > 1e-4 ? (curYaw - this.springs.prevYaw) / rawDt : 0;
      const vChestPitch = rawDt > 1e-4 ? (chestPitch - (this.springs.prevChestPitch || 0)) / rawDt : 0;
      const vChestRoll = rawDt > 1e-4 ? (chestRoll - this.springs.prevChestRoll) / rawDt : 0;
      this.springs.prevRootY = rootY;
      this.springs.prevHeadPitch = headPitch;
      this.springs.prevHeadRoll = headRoll;
      this.springs.prevYaw = curYaw;
      this.springs.prevChestPitch = chestPitch;
      this.springs.prevChestRoll = chestRoll;

      // Real-time 3D damped movement-driven fur physics (STRICTLY ZERO flutter when Charly is stationary!):
      const yawRad = curYaw * DEG;
      const fwdX = Math.sin(yawRad), fwdZ = Math.cos(yawRad);
      const rightX = Math.cos(yawRad), rightZ = -Math.sin(yawRad);
      const gSpd = pose.groundSpeed || 0;
      // Ignore tiny idle breathing/head-sway micro-velocity so Stand/Sit stay 100% still under pure gravity!
      const effChestVP = Math.abs(vChestPitch) > 6.0 ? vChestPitch : 0;
      const effVy = Math.abs(vy) > 0.025 ? vy : 0;
      const windDrag = clamp(gSpd * 0.0145 + Math.max(0, -effChestVP) * 0.00032, 0, 0.054);
      const rawLat = -vRoll * 0.00012 - vChestRoll * 0.00020 - vYaw * 0.00010;
      const latWhip = Math.abs(rawLat) > 0.004 ? clamp(rawLat - Math.sign(rawLat) * 0.004, -0.036, 0.036) : 0;
      const tFurX = -fwdX * windDrag + rightX * latWhip;
      const tFurZ = -fwdZ * windDrag + rightZ * latWhip;
      // Vertical lag reacts ONLY to real movement (stride bob, jumping, sitting up, lying down)
      const tFurY = clamp(-effVy * 0.052 + effChestVP * 0.00036, -0.044, 0.044);
      // Radial shake whip triggers ONLY on genuine high-speed shaking (never during calm walking/sitting!)
      const rawShake = Math.abs(vRoll) * 0.00018 + Math.abs(vChestRoll) * 0.00044 + Math.abs(vYaw) * 0.00012;
      const shakeEnergy = clamp(Math.max(0, rawShake - 0.036), 0, 0.042);
      const rawMove = gSpd * 0.34 + Math.abs(effVy) * 0.95 + Math.abs(effChestVP) * 0.008 + shakeEnergy * 30.0;
      const flutTgt = clamp(Math.max(0, rawMove - 0.05), 0.0, 1.35);
      // Lower damping (4.8..5.4) gives fluid follow-through during motion while settling cleanly to 0 when still!
      this._furInertia[0] = this._stepSpring(this.springs.furX, tFurX, rawDt, 62, 5.2);
      this._furInertia[1] = this._stepSpring(this.springs.furY, tFurY, rawDt, 66, 5.0);
      this._furInertia[2] = this._stepSpring(this.springs.furZ, tFurZ, rawDt, 62, 5.2);
      this._furShakeVal = Math.max(0, this._stepSpring(this.springs.furShake, shakeEnergy, rawDt, 82, 6.0));
      this._furFlutterVal = Math.max(0.0, this._stepSpring(this.springs.furFlutter, flutTgt, rawDt, 48, 7.2));
      if (this._furFlutterVal < 0.002 && flutTgt === 0) this._furFlutterVal = 0.0;
      if (rawDt > 0 && this._furFlutterVal > 0.002) {
        this._furTime += rawDt * (0.65 + Math.min(2.8, gSpd * 0.60 + this._furFlutterVal * 1.25));
      }

      // True 2-stage cascading floppy canine ear physics (strictly OUTSIDE skull/cheek — ZERO inward phasing!):
      //   - Mid ear (Ear_1) lifts softly outward with bounce, head roll & pitch inertia
      //   - Ear tip (Ear_2) lags & curls flexibly outward behind Mid ear -> soft deformable flop on the OUTSIDE!
      const tEarL = clamp(-vy * 22 + vRoll * 0.24 - vYaw * 0.08, 0, 38);
      const tEarR = clamp(-vy * 22 - vRoll * 0.24 + vYaw * 0.08, 0, 38);
      const eL1 = this._stepSpring(this.springs.earL1, tEarL, rawDt, 82, 6.2);
      const eL2 = this._stepSpring(this.springs.earL2, eL1 * 1.15 - this.springs.earL1.v * 0.055, rawDt, 54, 4.8);
      const eR1 = this._stepSpring(this.springs.earR1, tEarR, rawDt, 82, 6.2);
      const eR2 = this._stepSpring(this.springs.earR2, eR1 * 1.15 - this.springs.earR1.v * 0.055, rawDt, 54, 4.8);
      const tPitch = clamp(-vPitch * 0.22 + (pose.groundSpeed || 0) * 4.4 + vy * 14, -24, 28);
      const eP1 = this._stepSpring(this.springs.earPitch1, tPitch, rawDt, 70, 5.8);
      const eP2 = this._stepSpring(this.springs.earPitch2, eP1 * 1.15 - this.springs.earPitch1.v * 0.06, rawDt, 48, 4.5);

      const bandLag = this._stepSpring(this.springs.bandana, clamp(-vy * 18, -22, 22), rawDt, 125, 9);
      const tailLag = this._stepSpring(this.springs.tail, clamp(-vYaw * 0.16, -24, 24), rawDt, 75, 8);
      // Heavy fleshy soft-body upper lip flap (flew) springs: organic bounce & lag on gait, shakes, nods & barks!
      const tFlewL = clamp(-vy * 20 + vRoll * 0.24 - vYaw * 0.11, -18, 34);
      const tFlewR = clamp(-vy * 20 - vRoll * 0.24 + vYaw * 0.11, -18, 34);
      const tFlewP = clamp(-vPitch * 0.20 + (pose.groundSpeed || 0) * 3.0 + vy * 15, -18, 22);
      const flewL = this._stepSpring(this.springs.flewL, tFlewL, rawDt, 68, 5.2);
      const flewR = this._stepSpring(this.springs.flewR, tFlewR, rawDt, 68, 5.2);
      const flewP = this._stepSpring(this.springs.flewPitch, tFlewP, rawDt, 64, 5.4);

      // Apply cascading floppy flex strictly outward across Ear_0 -> Ear_1 -> Ear_2 (NEVER negative into head!)
      addR('Ear_L0', eP1 * 0.22, 0, Math.max(0, eL1 * 0.30));
      addR('Ear_L1', eP1 * 0.55, 0, Math.max(0, eL1 * 0.72));
      addR('Ear_L2', eP2 * 0.65, 0, clamp(eL2 * 0.85, 0, 34));
      addR('Ear_R0', eP1 * 0.22, 0, Math.min(0, -eR1 * 0.30));
      addR('Ear_R1', eP1 * 0.55, 0, Math.min(0, -eR1 * 0.72));
      addR('Ear_R2', eP2 * 0.65, 0, clamp(-eR2 * 0.85, -34, 0));
      // Independent fleshy upper lip flap (flew) inertia (safe no-op on models without Flew_L/R)
      addR('Flew_L', flewP * 0.45 - Math.max(0, flewL) * 0.22, 0, flewL * 0.85);
      addR('Flew_R', flewP * 0.45 - Math.max(0, flewR) * 0.22, 0, -flewR * 0.85);
      addR('BandanaTail_L', bandLag, 0, bandLag * 0.42);
      addR('BandanaTail_R', bandLag, 0, -bandLag * 0.42);
      addR('Tail2', 0, tailLag * 0.5, 0);
      addR('Tail3', 0, tailLag * 0.7, 0);
      addR('Tail4', 0, tailLag * 0.9, 0);

      // Smooth gaze tracking + subtle lifelike eye micro-saccades!
      const eyeBlocked = (pose.morph.happy_eyes || 0) > 0.35 || (pose.morph.blink_L || 0) > 0.5 || (pose.morph.wide_eyes || 0) > 0.7;
      if (rawDt > 0) {
        const gRate = Math.min(1, rawDt * 9);
        this._curLookYaw += (this.lookYaw - this._curLookYaw) * gRate;
        this._curLookPitch += (this.lookPitch - this._curLookPitch) * gRate;

        // Micro-saccades only when not manually looking far away
        this._saccadeTimer -= rawDt;
        if (this._saccadeTimer <= 0) {
          this._saccadeTimer = 0.95 + Math.random() * 1.9;
          if (Math.random() < 0.35) {
            this._saccadeYaw = 0; this._saccadePitch = 0;
          } else {
            this._saccadeYaw = (Math.random() * 2 - 1) * 7.5;
            this._saccadePitch = (Math.random() * 2 - 1) * 4.2;
          }
        }
        const sRate = Math.min(1, rawDt * 18); // crisp rapid saccadic eye flick!
        this._curSaccYaw += (this._saccadeYaw - this._curSaccYaw) * sRate;
        this._curSaccPitch += (this._saccadePitch - this._curSaccPitch) * sRate;
      }

      const effLookY = this._curLookYaw + (Math.abs(this.lookYaw) < 1 && !eyeBlocked ? this._curSaccYaw : 0);
      const effLookP = this._curLookPitch + (Math.abs(this.lookPitch) < 1 && !eyeBlocked ? this._curSaccPitch : 0);
      if (Math.abs(effLookY) > 0.05 || Math.abs(effLookP) > 0.05) {
        addR('Head', this._curLookPitch * 0.35, this._curLookYaw * 0.45, 0);
        addR('Eye_L', effLookP * 0.72, effLookY * 0.72, 0);
        addR('Eye_R', effLookP * 0.72, effLookY * 0.72, 0);
      }

      // Manual Studio face/head/ear overrides
      const fo = this.faceOverride;
      if (fo.headYaw || fo.headPitch || fo.headRoll) {
        addR('Head', fo.headPitch, fo.headYaw, fo.headRoll);
      }
      if (fo.earPerk) {
        addR('Ear_L0', -fo.earPerk * 0.25, 0, fo.earPerk);
        addR('Ear_R0', -fo.earPerk * 0.25, 0, -fo.earPerk);
      }
      // Static gravity pendulum on BOTH floppy ears AND hanging upper lip flaps (flews):
      //   - Ears & flews counter-pitch gently toward vertical when head pitches up/down (sniff, play_bow, proud!)
      //   - When head tilts sideways, the lower-side ear AND lower-side upper lip flap hang smoothly downward/outward under gravity!
      {
        const rx = (b) => (pose.rot[b] && pose.rot[b][0]) || 0;
        const rz = (b) => (pose.rot[b] && pose.rot[b][2]) || 0;
        const headPitchW = rx('Hips') + rx('Spine0') + rx('Spine1') + rx('Chest') + rx('Neck0') + rx('Neck1') + rx('Head');
        const headRollW = rz('Hips') + rz('Chest') + rz('Head');
        const gravPitch1 = clamp(-headPitchW * 0.55, -26, 26);
        const gravPitch2 = clamp(-headPitchW * 0.28, -14, 14);
        const gravRollL = clamp(Math.max(0, -headRollW) * 0.55, 0, 22);
        const gravRollR = clamp(-Math.max(0, headRollW) * 0.55, -22, 0);
        addR('Ear_L1', gravPitch1, 0, gravRollL);
        addR('Ear_L2', gravPitch2, 0, gravRollL * 0.45);
        addR('Ear_R1', gravPitch1, 0, gravRollR);
        addR('Ear_R2', gravPitch2, 0, gravRollR * 0.45);
        // Gravity pendulum on hanging overhanging upper lip flaps (Flew_L / Flew_R):
        //   - Looking down (+headPitchW) lets flews drape visibly forward/down under gravity (-pitch on Flew)
        //   - Tilting left (-headRollW) lets left overhanging lip flap hang downward (+roll on Flew_L) while right rests softly inward!
        const flewGravP = clamp(-headPitchW * 0.58, -22, 24);
        const flewGravRL = clamp(Math.max(0, -headRollW) * 0.72 - Math.max(0, headRollW) * 0.24, -8, 24);
        const flewGravRR = clamp(-Math.max(0, headRollW) * 0.72 + Math.max(0, -headRollW) * 0.24, -24, 8);
        addR('Flew_L', flewGravP, 0, flewGravRL);
        addR('Flew_R', flewGravP, 0, flewGravRR);
      }
      if (fo.jawOpen) {
        addR('Jaw', fo.jawOpen, 0, 0);
      }
      if (fo.tongueOut) {
        pose._tongueExt = Math.max(pose._tongueExt || 0, clamp(fo.tongueOut / 36, 0, 1));
      }
      // SOLID-SKULL COLLISION-FREE EAR PHYSICS ENFORCER:
      //   - Real canine ears CANNOT pass inward through the skull, cheek, or neck ruff!
      //   - At rest (pitch=0): ears hang flush outside the cheek (roll >= 0 on L, <= 0 on R).
      //   - When streaming back (run/jump) or swinging forward (sniff): enforce proportional outward clearance
      //     so the ears glide cleanly OUTSIDE the wider neck ruff & temple with ZERO head penetration!
      for (const side of ['L', 'R']) {
        const s = side === 'L' ? 1 : -1;
        const r0 = pose.rot[`Ear_${side}0`];
        const r1 = pose.rot[`Ear_${side}1`];
        const r2 = pose.rot[`Ear_${side}2`];
        const rx0 = r0 ? r0[0] : 0;
        const rx1 = r1 ? r1[0] : 0;
        const minOut0 = Math.min(18, Math.abs(rx0) * 0.42);
        const minOut1 = Math.min(10, Math.abs(rx0 + rx1) * 0.16);
        if (r0) r0[2] = s > 0 ? Math.max(minOut0, r0[2]) : Math.min(-minOut0, r0[2]);
        if (r1) r1[2] = s > 0 ? Math.max(minOut1, r1[2]) : Math.min(-minOut1, r1[2]);
        if (r2) r2[2] = s > 0 ? Math.max(0, r2[2]) : Math.min(0, r2[2]);
      }

      // SOLID-BODY COLLISION-FREE TONGUE PHYSICS ENFORCER:
      //   - A real tongue CANNOT pass through closed jaws, lower incisors, or the chin!
      //   - When Jaw < 10 deg: tongue stays 100% tucked inside the lower dental arch (0 phasing!)
      //   - When Jaw >= 10 deg & extended: tongue glides UP (+13mm) & FORWARD (+22mm) OVER the top of the
      //     lower incisors BEFORE curving gently down at the tip (strictly ABOVE the lower lip/chin!)
      {
        const jawNow = (pose.rot.Jaw && pose.rot.Jaw[0]) || 0;
        const animReq = pose.rot.Tongue1 ? clamp(pose.rot.Tongue1[0] / 18, 0, 1) : 0;
        const rawReq = Math.max(pose._tongueExt || 0, animReq);
        const jawClear = clamp((jawNow - 10.0) / 14.0, 0, 1);
        const ext = rawReq * jawClear;
        if (ext > 0.005) {
          pose.pos.Tongue0 = [0, 0.015 * ext, 0.032 * ext];
          pose.rot.Tongue0 = [-4.0 * ext, 0, 0];
          pose.rot.Tongue1 = [17.0 * ext * ext, 0, 0];
        } else {
          delete pose.pos.Tongue0;
          delete pose.rot.Tongue0;
          delete pose.rot.Tongue1;
        }
      }
      for (const mk in fo.morphs) {
        if (fo.morphs[mk] > 0.001) {
          pose.morph[mk] = Math.max(pose.morph[mk] || 0, clamp(fo.morphs[mk], 0, 1));
        }
      }

      // Natural blinking: random + occasional double-blink + blink-on-fast-head-turn!
      const headYawNow = (pose.rot.Head && pose.rot.Head[1]) || 0;
      const headYawVel = rawDt > 1e-4 ? Math.abs(headYawNow - this._prevHeadYaw) / rawDt : 0;
      this._prevHeadYaw = headYawNow;

      if (rawDt > 0) {
        this.blinkTimer -= rawDt;
        if ((this.blinkTimer <= 0 || (headYawVel > 55 && this.blinkTimer < 1.8)) && this.blinkVal <= 0) {
          this.blinkVal = 0.001;
          this._doubleBlinkQueued = Math.random() < 0.16;
          this.blinkTimer = 2.6 + Math.random() * 3.2;
        }
        if (this.blinkVal > 0) {
          this.blinkVal += rawDt / 0.135;
          if (this.blinkVal >= 1) {
            this.blinkVal = 0;
            if (this._doubleBlinkQueued) {
              this._doubleBlinkQueued = false;
              this.blinkTimer = 0.12; // quick second blink!
            }
          }
        }
      }
      if (!eyeBlocked && this.blinkVal > 0) {
        const b = Math.sin(this.blinkVal * Math.PI);
        pose.morph.blink_L = Math.max(pose.morph.blink_L || 0, b);
        pose.morph.blink_R = Math.max(pose.morph.blink_R || 0, b);
      }

      // (Panting was already evaluated BEFORE applyPoseIK so front legs stay decoupled!)
      // Real-time 5-Viseme Lip-Sync (Text-to-Viseme + WebAudio AnalyserNode + Organic Syllable Fallback)
      if (!mouthBlocked) {
        let mA = 0, mE = 0, mO = 0, mM = 0, mF = 0, jawAmt = 0, activeSpeech = 0;

        // 1. Text-to-viseme track (coarticulated Dutch/EN/DE/PL phonemes!)
        if (this._visemeTrack && this._visemeTrack.length) {
          this._visemeTime += rawDt;
          const lastEnd = this._visemeTrack[this._visemeTrack.length - 1].t1;
          if (this._visemeTime >= lastEnd) {
            this._visemeTrack = null;
          } else {
            const cur = this._visemeTrack.find((tk) => this._visemeTime >= tk.t0 && this._visemeTime < tk.t1);
            if (cur) {
              const localU = (this._visemeTime - cur.t0) / Math.max(0.01, cur.t1 - cur.t0);
              const env = Math.sin(Math.min(1, localU) * Math.PI);
              // Modulate by live WebAudio envelope if audio is actually playing!
              const gain = (this.externalSpeech && this.speechLevel > 0.04) ? clamp(0.45 + this.speechLevel * 0.85, 0.35, 1.1) : 1.0;
              const amp = clamp(env * gain, 0, 1);
              if (cur.v === 'A') mA = amp;
              else if (cur.v === 'E') mE = amp * 0.92;
              else if (cur.v === 'O') mO = amp;
              else if (cur.v === 'M') mM = amp * 0.95;
              else if (cur.v === 'F') mF = amp * 0.90;
              jawAmt = cur.open * amp * 24;
              activeSpeech = cur.v === '_' ? 0.1 : amp;
            }
          }
        }

        // 2. Pure WebAudio multi-band lip-sync when no text track is active
        if (activeSpeech <= 0.01 && this.externalSpeech && this.speechLevel > 0.02) {
          const lvl = this.speechLevel;
          mA = this.speechVowels[0];
          mE = this.speechVowels[1];
          mO = this.speechVowels[2];
          jawAmt = lvl * 24;
          activeSpeech = lvl;
        } else if (activeSpeech <= 0.01 && this.talking) {
          // 3. Warm organic conversational syllable cadence (smooth & expressive — zero rapid chattering!)
          this.talkPhase += rawDt * 11.0;
          const env = 0.52 + 0.34 * Math.sin(this.talkPhase) + 0.18 * Math.sin(this.talkPhase * 1.87 + 0.9);
          const lvl = clamp(env, 0, 1);
          const sel = (Math.sin(this.talkPhase * 0.43) + 1) * 0.5;
          mA = lvl * (0.45 + 0.40 * sel);
          mE = lvl * (0.42 - 0.26 * sel);
          mO = lvl * Math.max(0, Math.sin(this.talkPhase * 0.71) * 0.50);
          mM = lvl < 0.20 ? 0.55 : 0;
          jawAmt = lvl * 20;
          activeSpeech = lvl;
        }

        // Smoothly damp speech jaw motion so talking NEVER chatters mechanically!
        const targetSpeechJaw = activeSpeech > 0.02 ? jawAmt : 0;
        const jRate = rawDt > 0 ? Math.min(1, rawDt * 11) : 1;
        this._smoothJaw += (targetSpeechJaw - this._smoothJaw) * jRate;
        if (this._smoothJaw > 0.25) {
          addR('Jaw', this._smoothJaw, 0, 0);
          // Subtle living upper lip flap lift on open vowels while speaking
          const fLift = Math.min(1, this._smoothJaw / 22) * 3.5;
          addR('Flew_L', -fLift * 0.45, 0, fLift);
          addR('Flew_R', -fLift * 0.45, 0, -fLift);
        }
        if (activeSpeech > 0.02) {
          if (mA > 0.01) pose.morph.mouth_A = Math.max(pose.morph.mouth_A || 0, mA);
          if (mE > 0.01) pose.morph.mouth_E = Math.max(pose.morph.mouth_E || 0, mE);
          if (mO > 0.01) pose.morph.mouth_O = Math.max(pose.morph.mouth_O || 0, mO);
          if (mM > 0.01) pose.morph.mouth_mbp = Math.max(pose.morph.mouth_mbp || 0, mM);
          if (mF > 0.01) pose.morph.mouth_F = Math.max(pose.morph.mouth_F || 0, mF);
          // Subtle warm conversational head nod while talking!
          const nod = Math.sin(this.actionTime * 5.2) * 3.2 * activeSpeech;
          addR('Head', nod, Math.sin(this.actionTime * 2.4) * 2.5 * activeSpeech, 0);
        }
      }

      this.currentShadowScale = pose.shadowScale != null ? pose.shadowScale : 1;
      this._updateSkeleton(pose);
      this._drawScene(pose);
    }

    _updateSkeleton(pose) {
      const { nodes, order, joints, ibms } = this.data;
      const qChar = new Float32Array(4);
      const qTmp = new Float32Array(4);
      const qLocal = new Float32Array(4);
      const tLocal = new Float32Array(3);
      const pDelta = new Float32Array(3);

      for (const ni of order) {
        const n = nodes[ni];
        tLocal[0] = n.t[0]; tLocal[1] = n.t[1]; tLocal[2] = n.t[2];

        const pd = pose.pos[n.name];
        if (pd) {
          vec3TransformQuat(pDelta, pd, n.restParentWorldQInv);
          tLocal[0] += pDelta[0]; tLocal[1] += pDelta[1]; tLocal[2] += pDelta[2];
        }

        const rd = pose.rot[n.name];
        if (rd && (rd[0] || rd[1] || rd[2])) {
          quatFromEulerXYZ(qChar, rd[0], rd[1], rd[2]);
          quatMul(qTmp, n.restWorldQInv, qChar);
          quatMul(qChar, qTmp, n.restWorldQ);
          quatMul(qLocal, n.r, qChar);
        } else {
          qLocal[0] = n.r[0]; qLocal[1] = n.r[1]; qLocal[2] = n.r[2]; qLocal[3] = n.r[3];
        }

        mat4FromTRS(this.localMats[ni], tLocal, qLocal, n.s);
        if (n.parent >= 0) {
          mat4Mul(this.worldMats[ni], this.worldMats[n.parent], this.localMats[ni]);
        } else {
          this.worldMats[ni].set(this.localMats[ni]);
        }
      }

      const jm = this.jointMats;
      const tmpM = new Float32Array(16);
      for (let j = 0; j < joints.length && j < MAX_JOINTS; j++) {
        mat4Mul(tmpM, this.worldMats[joints[j]], ibms[j]);
        jm.set(tmpM, j * 16);
      }
    }

    _updateMorphBuffers(pose) {
      const gl = this.gl;
      const m = pose.morph;
      let sig = '';
      for (let i = 0; i < MORPH_KEYS.length; i++) {
        sig += (m[MORPH_KEYS[i]] || 0).toFixed(3) + ',';
      }

      for (const mesh of this.gpu.meshes) {
        for (const p of mesh.prims) {
          if (!p.workPos || p.lastMorphSig === sig) continue;
          p.lastMorphSig = sig;
          p.workPos.set(p.basePos);
          for (const key in p.morphs) {
            const w = m[key];
            if (!w || w < 1e-4) continue;
            const { idx, delta } = p.morphs[key];
            for (let i = 0; i < idx.length; i++) {
              const vo = idx[i] * 3;
              p.workPos[vo]     += delta[i * 3] * w;
              p.workPos[vo + 1] += delta[i * 3 + 1] * w;
              p.workPos[vo + 2] += delta[i * 3 + 2] * w;
            }
          }
          gl.bindBuffer(gl.ARRAY_BUFFER, p.posBuf);
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, p.workPos);
        }
      }
    }

    _drawScene(pose) {
      const gl = this.gl;
      const sh = this.shader;
      const w = this.canvas.width, h = this.canvas.height;
      gl.viewport(0, 0, w, h);
      gl.clearColor(this.bgColor[0] * this.bgAlpha, this.bgColor[1] * this.bgAlpha, this.bgColor[2] * this.bgAlpha, this.bgAlpha);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.CULL_FACE);

      this._updateMorphBuffers(pose);

      const yawR = this.cam.yaw * DEG, pitchR = this.cam.pitch * DEG;
      const dist = this.cam.dist;
      const tx = this.cam.targetX || 0, ty = this.cam.targetY || 0.62, tz = this.cam.targetZ || 0;
      const cx = tx + Math.sin(yawR) * Math.cos(pitchR) * dist;
      const cy = ty + Math.sin(pitchR) * dist;
      const cz = tz + Math.cos(yawR) * Math.cos(pitchR) * dist;
      this.camPos[0] = cx; this.camPos[1] = cy; this.camPos[2] = cz;

      const aspect = w / Math.max(1, h);
      const effFov = aspect < 0.95 ? Math.min(54, this.cam.fov / Math.pow(aspect, 0.52)) : this.cam.fov;
      mat4Perspective(this.projMat, effFov * DEG, aspect, 0.08, 30.0);
      mat4LookAt(this.viewMat, this.camPos, [tx, ty, tz], [0, 1, 0]);
      mat4Mul(this.viewProj, this.projMat, this.viewMat);

      const rootQ = quatFromEulerXYZ(new Float32Array(4), 0, pose.yaw || 0, 0);
      mat4FromTRS(this.modelMat, [0, 0, 0], rootQ, [1, 1, 1]);

      // PASS 0: Velocity-matched 3D studio floor grid at Y = 0.000 (verifies zero skating!)
      if (this.showGroundGrid && this.groundShader) {
        const gs = this.groundShader;
        gl.useProgram(gs.prog);
        gl.uniformMatrix4fv(gs.uViewProj, false, this.viewProj);
        gl.uniformMatrix4fv(gs.uModel, false, this.modelMat);
        gl.uniform1f(gs.uScroll, this._groundScroll);
        gl.uniform3fv(gs.uGridColor, this.gridColor);
        gl.uniform1f(gs.uShadowScale, this.currentShadowScale || 1.0);
        gl.disable(gl.CULL_FACE);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        gl.bindVertexArray(gs.vao);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
        gl.enable(gl.CULL_FACE);
      }

      gl.useProgram(sh.prog);
      gl.uniformMatrix4fv(sh.uViewProj, false, this.viewProj);
      gl.uniformMatrix4fv(sh.uModel, false, this.modelMat);
      gl.uniformMatrix4fv(sh.uJoints, false, this.jointMats);
      gl.uniform1i(sh.uStyleMode, this.styleMode);
      gl.uniform3fv(sh.uCamPos, this.camPos);
      gl.uniform3fv(sh.uOutlineColor, this.outlineColor);
      gl.uniform3fv(sh.uFurInertia, this._furInertia);
      gl.uniform1f(sh.uFurShake, this._furShakeVal);
      gl.uniform1f(sh.uFurFlutter, this._furFlutterVal);
      gl.uniform1f(sh.uFurTime, this._furTime);

      const mats = this.data.materials;
      const outlineW = this.styleMode === 0 ? 0.0110 : (this.styleMode === 1 ? 0.0052 : 0.0);

      // PASS 1: Inverted-hull warm chocolate ink outline
      if (outlineW > 0) {
        gl.cullFace(gl.FRONT);
        gl.uniform1i(sh.uOutlinePass, 1);
        gl.uniform1f(sh.uOutlineWidth, outlineW);
        for (const mesh of this.gpu.meshes) {
          if (mesh.isProp && pose.pencil < 0.05) continue;
          for (const p of mesh.prims) {
            const mat = mats[p.matIdx];
            if (mat.noOutline) continue;
            gl.bindVertexArray(p.vao);
            gl.drawElements(gl.TRIANGLES, p.idxCount, p.idxType, 0);
          }
        }
      }

      // PASS 2: Shaded opaque character / skeleton surface
      gl.cullFace(gl.BACK);
      gl.disable(gl.BLEND);
      gl.depthMask(true);
      gl.uniform1i(sh.uOutlinePass, 0);
      gl.uniform1i(sh.uShellPass, 0);
      gl.uniform1f(sh.uOutlineWidth, 0.0);
      let hasShellPrims = false;
      for (const mesh of this.gpu.meshes) {
        if (mesh.isProp && pose.pencil < 0.05) continue;
        for (const p of mesh.prims) {
          const mat = mats[p.matIdx];
          if (mat.isShell) { hasShellPrims = true; continue; }
          gl.uniform4fv(sh.uBaseColor, mat.color);
          gl.uniform1i(sh.uUnlitBright, mat.unlitBright ? 1 : 0);
          gl.uniform1i(sh.uGlossyNose, mat.glossyNose ? 1 : 0);
          gl.uniform1i(sh.uIsFur, mat.isFur ? 1 : 0);
          gl.activeTexture(gl.TEXTURE0);
          if (mat.imageIdx >= 0 && this.gpu.textures[mat.imageIdx]) {
            gl.bindTexture(gl.TEXTURE_2D, this.gpu.textures[mat.imageIdx]);
            gl.uniform1i(sh.uHasTex, 1);
          } else {
            gl.bindTexture(gl.TEXTURE_2D, this.whiteTex);
            gl.uniform1i(sh.uHasTex, 0);
          }
          gl.uniform1i(sh.uTex, 0);
          if (mat.doubleSided) gl.disable(gl.CULL_FACE);
          else gl.enable(gl.CULL_FACE);
          gl.bindVertexArray(p.vao);
          gl.drawElements(gl.TRIANGLES, p.idxCount, p.idxType, 0);
        }
      }
      gl.enable(gl.CULL_FACE);

      // PASS 3: TurboSquid-style Fresnel translucent anatomical flesh/skin shell
      if (hasShellPrims && this.shellOpacity > 0.005) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(this.shellOpacity >= 0.98);
        gl.cullFace(gl.BACK);
        gl.uniform1i(sh.uShellPass, 1);
        gl.uniform1f(sh.uShellOpacity, this.shellOpacity);
        gl.uniform1i(sh.uHasTex, 0);
        for (const mesh of this.gpu.meshes) {
          for (const p of mesh.prims) {
            const mat = mats[p.matIdx];
            if (!mat.isShell) continue;
            gl.uniform4fv(sh.uBaseColor, mat.color);
            gl.bindVertexArray(p.vao);
            gl.drawElements(gl.TRIANGLES, p.idxCount, p.idxType, 0);
          }
        }
        gl.uniform1i(sh.uShellPass, 0);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
      }
      gl.bindVertexArray(null);
    }

    setShellOpacity(v) {
      this.shellOpacity = clamp(Number(v) || 0, 0, 1);
    }
  }

  CharlyRig.loadGLB = loadGLB;
  CharlyRig.compileTextVisemes = compileTextVisemes;
  CharlyRig.MORPH_KEYS = MORPH_KEYS;
  return CharlyRig;
});
