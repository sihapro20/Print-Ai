/*
 * Magic Scan Pro - drop-in scannerPage() replacement for Print Workspace Pro
 * Requires the existing app.js to call scannerPage() and insert its returned HTML.
 * OpenCV.js is loaded from its official public CDN when needed.
 * Features: image/camera input, automatic 4-corner detection, perspective crop,
 * document cleanup, black & white, grayscale, brightness/contrast, rotate, JPG, print.
 * Note: this is perspective correction, NOT full curved-page dewarping.
 */
(function () {
  'use strict';

  const STATE = {
    source: null,
    output: null,
    cvReady: false,
    cvLoading: false,
    rotation: 0,
    mode: 'color',
    brightness: 0,
    contrast: 1,
    detected: false
  };

  function loadOpenCV() {
    if (window.cv && window.cv.Mat) return Promise.resolve(window.cv);
    if (window.__magicScanCvPromise) return window.__magicScanCvPromise;
    window.__magicScanCvPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.async = true;
      script.src = 'https://docs.opencv.org/4.x/opencv.js';
      script.onload = () => {
        const started = Date.now();
        const check = () => {
          if (window.cv && window.cv.Mat) return resolve(window.cv);
          if (Date.now() - started > 35000) { window.__magicScanCvPromise = null; return reject(new Error('OpenCV មិនទាន់រួចរាល់ក្នុងរយៈពេល 35 វិនាទី។ សូម Refresh ទំព័រ ពិនិត្យអ៊ីនធឺណិត ហើយសាកល្បងម្ដងទៀត។')); }
          setTimeout(check, 150);
        };
        check();
      };
      script.onerror = () => { window.__magicScanCvPromise = null; reject(new Error('មិនអាចទាញយក OpenCV.js បានទេ។ សូមពិនិត្យអ៊ីនធឺណិត ហើយសាកល្បងម្ដងទៀត។')); };
      document.head.appendChild(script);
    });
    return window.__magicScanCvPromise;
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  }

  // This function intentionally replaces the scannerPage() from app.js.
  window.scannerPage = function scannerPage() {
    return `
      <section class="magic-scan-pro" style="max-width:1000px;margin:auto;padding:16px;color:var(--text,#172033)">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
          <div><h2 style="margin:0 0 6px">📄 Magic Scan Pro</h2><p style="margin:0;color:var(--muted,#64748b)">ស្កេនក្រដាស • កែគែម • សម្អាត • រក្សាទុក</p></div>
          <span style="font-size:12px;padding:6px 10px;border-radius:20px;background:#e0f2fe;color:#075985">OpenCV Scanner</span>
        </div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;margin:16px 0">
          <label style="display:inline-flex;align-items:center;gap:8px;background:#2563eb;color:white;padding:10px 14px;border-radius:10px;cursor:pointer">📷 ថត / ជ្រើសរូប<input id="ms-file" type="file" accept="image/*" capture="environment" style="display:none" onchange="MagicScanPro.loadFile(this.files[0])"></label>
          <button type="button" onclick="MagicScanPro.detectEdges()" style="padding:10px 14px;border:0;border-radius:10px;background:#0f766e;color:white;cursor:pointer">🔎 រកគែមស្វ័យប្រវត្តិ</button>
          <button type="button" onclick="MagicScanPro.reset()" style="padding:10px 14px;border:1px solid #cbd5e1;border-radius:10px;background:white;cursor:pointer">↺ ចាប់ផ្តើមថ្មី</button>
        </div>
        <div id="ms-status" role="status" style="padding:10px 12px;border-radius:9px;background:#f1f5f9;color:#334155;margin-bottom:12px">សូមជ្រើសរូបថតក្រដាសជាមុន។</div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:14px">
          <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:14px;padding:12px;min-width:0">
            <h3 style="font-size:16px;margin:0 0 10px">រូបដើម</h3>
            <div style="min-height:220px;display:grid;place-items:center;background:#e2e8f0;border-radius:10px;overflow:hidden"><img id="ms-original" alt="រូបដើម" style="display:none;max-width:100%;max-height:520px;object-fit:contain"><span id="ms-original-empty" style="color:#64748b">មិនទាន់មានរូបភាព</span></div>
          </div>
          <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:14px;padding:12px;min-width:0">
            <h3 style="font-size:16px;margin:0 0 10px">លទ្ធផលស្កេន</h3>
            <div style="min-height:220px;display:grid;place-items:center;background:#e2e8f0;border-radius:10px;overflow:hidden"><canvas id="ms-result" style="display:none;max-width:100%;max-height:520px;object-fit:contain"></canvas><span id="ms-result-empty" style="color:#64748b">លទ្ធផលនឹងបង្ហាញនៅទីនេះ</span></div>
          </div>
        </div>
        <div style="margin-top:14px;padding:14px;border:1px solid #e2e8f0;border-radius:14px">
          <h3 style="font-size:16px;margin:0 0 12px">កែរូបភាព</h3>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" onclick="MagicScanPro.applyMode('color')" class="ms-mode">ពណ៌ដើម</button>
            <button type="button" onclick="MagicScanPro.applyMode('clean')" class="ms-mode">✨ សម្អាតក្រដាស</button>
            <button type="button" onclick="MagicScanPro.applyMode('bw')" class="ms-mode">សខ្មៅ</button>
            <button type="button" onclick="MagicScanPro.applyMode('gray')" class="ms-mode">ប្រផេះ</button>
            <button type="button" onclick="MagicScanPro.rotate(-90)" class="ms-mode">⟲ បង្វិលឆ្វេង</button>
            <button type="button" onclick="MagicScanPro.rotate(90)" class="ms-mode">⟳ បង្វិលស្តាំ</button>
          </div>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;margin-top:14px">
            <label style="font-size:14px">ពន្លឺ <strong id="ms-bright-label">0</strong><input id="ms-bright" type="range" min="-80" max="80" value="0" style="display:block;width:100%" oninput="MagicScanPro.setAdjustments()"></label>
            <label style="font-size:14px">កម្រិតពណ៌ <strong id="ms-contrast-label">100%</strong><input id="ms-contrast" type="range" min="50" max="180" value="100" style="display:block;width:100%" oninput="MagicScanPro.setAdjustments()"></label>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:16px">
            <button type="button" onclick="MagicScanPro.saveJpg()" style="padding:11px 16px;border:0;border-radius:10px;background:#16a34a;color:white;cursor:pointer">⬇ រក្សាទុក JPG</button>
            <button type="button" onclick="MagicScanPro.print()" style="padding:11px 16px;border:0;border-radius:10px;background:#334155;color:white;cursor:pointer">🖨 បោះពុម្ព</button>
          </div>
        </div>
        <p style="font-size:12px;line-height:1.6;color:#64748b;margin:12px 2px">ចំណាំ៖ ការរកគែមអាចមិនជោគជ័យ ប្រសិនបើគែមក្រដាសមិនច្បាស់ ឬមានវត្ថុបាំង។ “សម្អាតក្រដាស” ជួយកាត់បន្ថយស្រមោល និងបង្កើនភាពច្បាស់ ប៉ុន្តែមិនមែន AI លុបស្នាម ឬកែទំព័រកោង (Dewarping) ទេ។</p>
      </section>
      <style>
        .magic-scan-pro .ms-mode{padding:9px 12px;border:1px solid #cbd5e1;border-radius:9px;background:white;cursor:pointer}
        .magic-scan-pro button:focus-visible,.magic-scan-pro label:focus-within{outline:3px solid #93c5fd;outline-offset:2px}
        @media print{body *{visibility:hidden!important}.magic-scan-pro #ms-result,.magic-scan-pro #ms-result *{visibility:visible!important}.magic-scan-pro #ms-result{position:fixed;left:0;top:0;max-width:100%;max-height:100%;width:auto;height:auto}}
      </style>`;
  };

  function status(message, error) {
    const el = document.getElementById('ms-status');
    if (!el) return;
    el.textContent = message;
    el.style.background = error ? '#fee2e2' : '#f1f5f9';
    el.style.color = error ? '#991b1b' : '#334155';
  }

  function getCanvas() { return document.getElementById('ms-result'); }
  function getImageDataCanvas(img) {
    const c = document.createElement('canvas');
    c.width = img.naturalWidth || img.width;
    c.height = img.naturalHeight || img.height;
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c;
  }

  function showCanvas(canvas) {
    const out = getCanvas();
    if (!out) return;
    out.width = canvas.width; out.height = canvas.height;
    out.getContext('2d').clearRect(0, 0, out.width, out.height);
    out.getContext('2d').drawImage(canvas, 0, 0);
    out.style.display = 'block';
    const empty = document.getElementById('ms-result-empty'); if (empty) empty.style.display = 'none';
    STATE.output = out;
  }

  function rotateCanvas(src, degrees) {
    const rad = degrees * Math.PI / 180;
    const swap = Math.abs(degrees) % 180 === 90;
    const c = document.createElement('canvas');
    c.width = swap ? src.height : src.width;
    c.height = swap ? src.width : src.height;
    const ctx = c.getContext('2d');
    ctx.translate(c.width / 2, c.height / 2); ctx.rotate(rad);
    ctx.drawImage(src, -src.width / 2, -src.height / 2);
    return c;
  }

  function orderCorners(points) {
    const sums = points.map(p => p.x + p.y);
    const diffs = points.map(p => p.x - p.y);
    return [points[sums.indexOf(Math.min(...sums))], points[diffs.indexOf(Math.max(...diffs))], points[sums.indexOf(Math.max(...sums))], points[diffs.indexOf(Math.min(...diffs))]];
  }

  function detectQuad(cv, src) {
    const maxSide = 1600;
    const scale = Math.min(1, maxSide / Math.max(src.width, src.height));
    const work = document.createElement('canvas');
    work.width = Math.max(1, Math.round(src.width * scale));
    work.height = Math.max(1, Math.round(src.height * scale));
    work.getContext('2d').drawImage(src, 0, 0, work.width, work.height);

    const mat = cv.imread(work), gray = new cv.Mat(), blur = new cv.Mat();
    const edges = new cv.Mat(), closed = new cv.Mat();
    const hierarchy = new cv.Mat();
    let best = null, bestArea = 0;
    try {
      cv.cvtColor(mat, gray, cv.COLOR_RGBA2GRAY);
      cv.GaussianBlur(gray, blur, new cv.Size(5, 5), 0);
      const kernel = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(7, 7));
      // Several thresholds help with different lighting and paper/background contrast.
      for (const [low, high] of [[35, 110], [50, 150], [75, 200]]) {
        cv.Canny(blur, edges, low, high);
        cv.morphologyEx(edges, closed, cv.MORPH_CLOSE, kernel);
        // Use a fresh contour vector for each threshold pass.
        const found = new cv.MatVector();
        cv.findContours(closed, found, hierarchy, cv.RETR_LIST, cv.CHAIN_APPROX_SIMPLE);
        for (let i = 0; i < found.size(); i++) {
          const contour = found.get(i);
          const perimeter = cv.arcLength(contour, true);
          for (const epsilonFactor of [0.015, 0.02, 0.03]) {
            const approx = new cv.Mat();
            cv.approxPolyDP(contour, approx, epsilonFactor * perimeter, true);
            const area = Math.abs(cv.contourArea(approx));
            if (approx.rows === 4 && area > bestArea && area > work.width * work.height * 0.06 && cv.isContourConvex(approx)) {
              const pts = [];
              for (let j = 0; j < 4; j++) {
                const point = approx.intPtr(j, 0);
                pts.push({ x: point[0] / scale, y: point[1] / scale });
              }
              best = orderCorners(pts);
              bestArea = area;
            }
            approx.delete();
          }
          contour.delete();
        }
        found.delete();
        if (best && bestArea > work.width * work.height * 0.18) break;
      }
      kernel.delete();
    } finally {
      mat.delete(); gray.delete(); blur.delete(); edges.delete(); closed.delete();
      hierarchy.delete();
    }
    return best;
  }

  function perspectiveCrop(cv, src, p) {
    const [tl, tr, br, bl] = p;
    const dist = (a,b) => Math.hypot(a.x-b.x, a.y-b.y);
    const width = Math.max(1, Math.round(Math.max(dist(br,bl), dist(tr,tl))));
    const height = Math.max(1, Math.round(Math.max(dist(tr,br), dist(tl,bl))));
    const input = cv.imread(src);
    const srcPts = cv.matFromArray(4, 1, cv.CV_32FC2, [tl.x,tl.y,tr.x,tr.y,br.x,br.y,bl.x,bl.y]);
    const dstPts = cv.matFromArray(4, 1, cv.CV_32FC2, [0,0,width-1,0,width-1,height-1,0,height-1]);
    const transform = cv.getPerspectiveTransform(srcPts, dstPts);
    const output = new cv.Mat();
    cv.warpPerspective(input, output, transform, new cv.Size(width,height), cv.INTER_CUBIC, cv.BORDER_REPLICATE);
    const canvas = document.createElement('canvas'); cv.imshow(canvas, output);
    input.delete(); srcPts.delete(); dstPts.delete(); transform.delete(); output.delete();
    return canvas;
  }

  function processMode(src, mode, brightness, contrast) {
    const c = document.createElement('canvas'); c.width = src.width; c.height = src.height;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(src, 0, 0);
    const image = ctx.getImageData(0, 0, c.width, c.height), d = image.data;
    const factor = Number(contrast), offset = Number(brightness);

    // Build a low-resolution local illumination map for the Clean mode.
    // This reduces broad shadows without pretending to reconstruct missing detail.
    let background = null, bw = 0, bh = 0;
    if (mode === 'clean') {
      const scale = Math.min(1, 700 / Math.max(c.width, c.height));
      bw = Math.max(1, Math.round(c.width * scale));
      bh = Math.max(1, Math.round(c.height * scale));
      const small = document.createElement('canvas'); small.width = bw; small.height = bh;
      const sx = small.getContext('2d', { willReadFrequently: true });
      sx.drawImage(src, 0, 0, bw, bh);
      const sd = sx.getImageData(0, 0, bw, bh).data;
      const lum = new Float32Array(bw * bh);
      for (let i = 0, j = 0; i < sd.length; i += 4, j++) lum[j] = 0.299 * sd[i] + 0.587 * sd[i + 1] + 0.114 * sd[i + 2];
      // Box blur, using a compact separable running average.
      const radius = Math.max(4, Math.round(Math.min(bw, bh) * 0.018));
      const tmp = new Float32Array(bw * bh), out = new Float32Array(bw * bh);
      for (let y = 0; y < bh; y++) {
        let sum = 0;
        for (let x = -radius; x <= radius; x++) sum += lum[y * bw + Math.max(0, Math.min(bw - 1, x))];
        for (let x = 0; x < bw; x++) {
          tmp[y * bw + x] = sum / (radius * 2 + 1);
          const removeX = Math.max(0, x - radius), addX = Math.min(bw - 1, x + radius + 1);
          sum += lum[y * bw + addX] - lum[y * bw + removeX];
        }
      }
      for (let x = 0; x < bw; x++) {
        let sum = 0;
        for (let y = -radius; y <= radius; y++) sum += tmp[Math.max(0, Math.min(bh - 1, y)) * bw + x];
        for (let y = 0; y < bh; y++) {
          out[y * bw + x] = sum / (radius * 2 + 1);
          const removeY = Math.max(0, y - radius), addY = Math.min(bh - 1, y + radius + 1);
          sum += tmp[addY * bw + x] - tmp[removeY * bw + x];
        }
      }
      background = out;
    }

    for (let y = 0; y < c.height; y++) {
      for (let x = 0; x < c.width; x++) {
        const i = (y * c.width + x) * 4;
        let r = d[i], g = d[i + 1], b = d[i + 2];
        let gray = 0.299 * r + 0.587 * g + 0.114 * b;
        if (mode === 'gray' || mode === 'bw' || mode === 'clean') r = g = b = gray;
        if (mode === 'clean') {
          const bx = Math.min(bw - 1, Math.floor(x * bw / c.width));
          const by = Math.min(bh - 1, Math.floor(y * bh / c.height));
          const localBg = Math.max(35, background[by * bw + bx]);
          gray = Math.max(0, Math.min(255, (gray / localBg) * 238));
          // Lift paper whites while keeping dark text visible.
          gray = Math.max(0, Math.min(255, (gray - 128) * 1.22 + 142));
          r = g = b = gray;
        }
        if (mode === 'bw') { const v = gray > 165 ? 255 : 0; r = g = b = v; }
        r = (r - 128) * factor + 128 + offset;
        g = (g - 128) * factor + 128 + offset;
        b = (b - 128) * factor + 128 + offset;
        d[i] = Math.max(0, Math.min(255, r));
        d[i + 1] = Math.max(0, Math.min(255, g));
        d[i + 2] = Math.max(0, Math.min(255, b));
      }
    }
    ctx.putImageData(image, 0, 0);
    return c;
  }

  function redraw() {
    if (!STATE.source) return;
    let src = STATE.source;
    if (STATE.rotation) src = rotateCanvas(src, STATE.rotation);
    const bright = Number(document.getElementById('ms-bright')?.value || 0);
    const contrast = Number(document.getElementById('ms-contrast')?.value || 100) / 100;
    showCanvas(processMode(src, STATE.mode, bright, contrast));
    const bl = document.getElementById('ms-bright-label'); if (bl) bl.textContent = String(bright);
    const cl = document.getElementById('ms-contrast-label'); if (cl) cl.textContent = Math.round(contrast*100)+'%';
  }

  window.MagicScanPro = {
    async loadFile(file) {
      if (!file) return;
      if (!file.type || !file.type.startsWith('image/')) { status('សូមជ្រើសឯកសាររូបភាព។', true); return; }
      const url = URL.createObjectURL(file), img = new Image();
      img.onload = () => {
        const max = 2600, scale = Math.min(1, max/Math.max(img.naturalWidth,img.naturalHeight));
        const c = document.createElement('canvas'); c.width=Math.round(img.naturalWidth*scale); c.height=Math.round(img.naturalHeight*scale);
        c.getContext('2d').drawImage(img,0,0,c.width,c.height);
        STATE.source=c; STATE.output=null; STATE.rotation=0; STATE.mode='color'; STATE.detected=false;
        const preview=document.getElementById('ms-original'); if(preview){preview.src=url;preview.style.display='block';}
        const empty=document.getElementById('ms-original-empty'); if(empty) empty.style.display='none';
        redraw(); status('បានផ្ទុករូបភាព។ ចុច “រកគែមស្វ័យប្រវត្តិ” ដើម្បីកាត់ក្រដាស។');
      };
      img.onerror=()=>{URL.revokeObjectURL(url);status('មិនអាចបើករូបភាពនេះបានទេ។',true);};
      img.src=url;
    },
    async detectEdges() {
      if (!STATE.source) { status('សូមជ្រើសរូបភាពជាមុនសិន។',true); return; }
      status('កំពុងស្វែងរកគែមក្រដាស...');
      try {
        const cv=await loadOpenCV();
        const corners=detectQuad(cv,STATE.source);
        if(!corners){status('រកមិនឃើញគែមក្រដាសច្បាស់ទេ។ សាកល្បងថតលើផ្ទៃខាងក្រោយដែលមានពណ៌ខុសពីក្រដាស។',true);return;}
        STATE.source=perspectiveCrop(cv,STATE.source,corners);
        STATE.rotation=0; STATE.mode='color'; STATE.detected=true; redraw();
        status('បានរកឃើញគែម និងកែទម្រង់ក្រដាសរួចរាល់។');
      } catch(e) { status(e.message || 'មានបញ្ហាក្នុងការស្កេន។',true); }
    },
    applyMode(mode) { if(!STATE.source)return status('សូមជ្រើសរូបភាពជាមុនសិន។',true); STATE.mode=mode; redraw(); },
    rotate(deg) { if(!STATE.source)return status('សូមជ្រើសរូបភាពជាមុនសិន។',true); STATE.rotation=(STATE.rotation+deg)%360; redraw(); },
    setAdjustments() { redraw(); },
    reset() {
      STATE.source=null;STATE.output=null;STATE.rotation=0;STATE.mode='color';
      const f=document.getElementById('ms-file');if(f)f.value='';
      const o=document.getElementById('ms-original');if(o){o.removeAttribute('src');o.style.display='none';}
      const oe=document.getElementById('ms-original-empty');if(oe)oe.style.display='block';
      const c=getCanvas();if(c){c.width=0;c.height=0;c.style.display='none';}
      const ce=document.getElementById('ms-result-empty');if(ce)ce.style.display='block';
      const b=document.getElementById('ms-bright');if(b)b.value=0;
      const k=document.getElementById('ms-contrast');if(k)k.value=100;
      status('សូមជ្រើសរូបថតក្រដាសជាមុន។');
    },
    saveJpg() {
      const c=getCanvas();if(!c||!c.width)return status('មិនទាន់មានលទ្ធផលសម្រាប់រក្សាទុកទេ។',true);
      const a=document.createElement('a');a.href=c.toDataURL('image/jpeg',0.95);a.download='magic-scan-pro.jpg';a.click();
    },
    print() {
      const c=getCanvas();if(!c||!c.width)return status('មិនទាន់មានរូបភាពសម្រាប់បោះពុម្ពទេ។',true);
      const data=c.toDataURL('image/png');const w=window.open('','_blank');
      if(!w){status('កម្មវិធីរុករកបានរារាំងផ្ទាំងបោះពុម្ព។ សូមអនុញ្ញាត Pop-ups។',true);return;}
      w.document.write('<!doctype html><html><head><title>Print Scan</title><style>body{margin:0;text-align:center}img{max-width:100%;max-height:100vh;object-fit:contain}@page{margin:8mm}</style></head><body><img src="'+data+'" onload="window.print()"></body></html>');w.document.close();
    }
  };
})();
