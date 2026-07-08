# Kế hoạch phát triển — GlowLens

> Biến `glowlens-app-spec.md` thành lộ trình build cụ thể, theo thứ tự phụ thuộc.
> Nguyên tắc: **dựng xương sống real-time trước, làm đẹp da sau, cinematic + polish cuối.**
> Rủi ro lớn nhất (skin mask, bilateral shader) được đưa vào giữa — sau khi pipeline đã chạy — để không chặn tiến độ.

---

## 0. Chốt kiến trúc kỹ thuật (đọc trước khi viết dòng code đầu)

Những quyết định này ảnh hưởng toàn bộ codebase — chốt trước để không phải refactor.

### 0.1 Render pipeline = chuỗi FBO ping-pong

Không render 1 shader khổng lồ. Dùng nhiều pass, mỗi pass đọc texture → ghi vào framebuffer (FBO), pass sau đọc kết quả pass trước (ping-pong 2 FBO).

```
imageTex ─┐
          ├─► [Blur H] ─► [Blur V] ─► blurTex        (chỉ chạy khi Smooth > 0)
          │
imageTex ─┴─ + blurTex + maskTex ─► [Skin pass]   ─► t0
                                     [Color pass]  ─► t1
                                     [LUT/Cine]    ─► screen (hoặc export FBO)
```

- **Vì sao tách pass:** làm mịn da cần lấy mẫu vùng lân cận (blur) — bắt buộc pass riêng ghi ra texture. Các pass còn lại per-pixel, rẻ, có thể gộp nhưng tách ra cho dễ debug/bật-tắt.
- **Tối ưu:** pass Blur chỉ chạy khi `smooth > 0`; pass Skin chỉ chạy khi có mask + có slider da > 0; nếu tất cả = 0 thì bỏ qua, đỡ tốn GPU.

### 0.2 Hệ toạ độ — cạm bẫy số 1

- MediaPipe trả landmark **normalized [0,1], gốc góc trên-trái**.
- Texture WebGL **gốc góc dưới-trái** → phải **flip Y** ở đâu đó (thống nhất 1 chỗ, ghi comment rõ). Khuyến nghị: flip khi upload texture (`UNPACK_FLIP_Y_WEBGL = true`) và giữ landmark ở toạ độ ảnh, hoặc flip landmark khi vẽ mask. **Chọn 1, ghi thành hằng số, không trộn.**
- Mask sinh từ landmark normalized ⇒ **độc lập độ phân giải** ⇒ render mask ở preview-res khi edit, render lại (hoặc upscale bilinear) ở full-res khi export.

### 0.3 Chiến lược sinh Skin Mask (pragmatic, không cầu kỳ)

Không cố làm tất cả trong shader. Kết hợp Canvas2D (hình học) + shader (tinh chỉnh màu):

1. **Canvas2D — polygon:** vẽ path từ landmark viền mặt (face oval) fill trắng; dùng `globalCompositeOperation = 'destination-out'` đục lỗ mắt/lông mày/môi/lỗ mũi. Nhiều mặt = vẽ chồng (union).
2. **Feather:** blur mép mask — bắt đầu bằng `ctx.filter = 'blur(Npx)'` cho nhanh, nếu chưa mượt thì chuyển sang separable Gaussian trong shader.
3. **YCbCr refine (tuỳ chọn, thêm sau):** 1 shader pass `mask_refine.frag` — AND mask hình học với điều kiện skin-tone trong YCbCr (Cb/Cr nằm dải da) để cắt phần lem sang tóc/nền. Có thể bỏ ở M3, thêm ở M3.5 nếu thấy lem.
4. Upload kết quả thành `maskTex` (grayscale, kênh R hoặc alpha).

### 0.4 State → Render: rAF loop, không render theo event

- Zustand giữ slider values. Component canvas subscribe store.
- Mỗi lần state đổi → set cờ `dirty = true`, **không render ngay**.
- 1 vòng lặp `requestAnimationFrame` duy nhất: nếu `dirty` thì render 1 frame rồi hạ cờ. ⇒ tối đa 1 render/frame dù kéo slider bắn 100 event/giây.
- Slider dùng `input` event (cập nhật lúc kéo, không đợi `change`).

### 0.5 Bilateral / làm mịn — cách tiếp cận & fallback

- **Bản đầu (đủ tốt để demo):** *frequency separation*. `low = Gaussian blur (2-pass separable)`. `high = image − low`. `output = low + high * (1 − smooth)` → mịn nhưng còn dải sáng lớn; blend theo mask + theo cường độ.
- **Nâng cấp:** thay Gaussian bằng **bilateral/surface-blur approximation** (blur nhưng bỏ qua pixel lệch luminance lớn → giữ cạnh mắt/mũi). Kernel 9×9, cap ở preview 1600px.
- **Fallback khi FPS < 30:** giảm kernel / blur trên texture downscale 1/2 rồi upsample.

---

## 1. Milestone roadmap

| MS | Tên | Kết quả then chốt (DoD ngắn) | Rủi ro |
|---|---|---|---|
| **M0 ✅** | Scaffold + I/O | Next.js chạy, kéo-thả ảnh hiện lên canvas WebGL, export ra file | Thấp |
| **M1 ✅** | Xương sống real-time | 5 slider màu → uniform → rAF render, mượt 60fps | **Cao** (nền tảng) |
| **M2 ✅** | MediaPipe landmark | Thả ảnh → detect 478 landmark, vẽ debug overlay đúng vị trí (+ 2 tầng & Face ID, §5b) | TB |
| **M3 ✅** | Skin mask + làm đẹp da | Mịn/trắng/đều màu chỉ ăn vùng da, mắt-tóc giữ nét (mask polygon; nâng cấp segmentation ở B1) | **Cao** |
| **M3.5** | Auto | 1 nút phân tích histogram da → set preset hợp lý (mở rộng thành B2) | TB |
| **M4 ✅** | Cinematic | LUT picker + 6 LUT + vignette + grain | TB |
| **B1–B5 ✅** | Beauty pipeline đa vùng | Parsing đa lớp, analysis+Auto, mắt/môi/tóc, makeup, 4 preset tổng hợp — **xem §5c** | TB–Cao |
| **G1 ✅** | Geometry warp (client) | To mắt / thon mũi / nâng mũi / thon mặt / cằm V-line bằng warp field từ landmark — **xem §5d** | TB |
| **G2 🔜** | AI Vision Advisor (BYOK) | Key vault + adapter Gemini/Ollama → auto-adjust thông minh (chỉ trả JSON) — §5d | TB |
| **G3 🔜** | AI Pixel Refinement (opt-in) | Crop+mask → Gemini 2.5 Flash Image → composite về client — §5d | Cao |
| **M5** | UX + edge case | So sánh trước/sau, reset, no-face, ảnh lớn, mobile responsive | TB |
| **M6** | Export full-res + hoàn thiện P1 | Export đúng preview ở full-res; đạt hết DoD Phase 1 | TB |

> M0→M1 là ưu tiên tuyệt đối: khi kéo slider màu mượt 60fps nghĩa là kiến trúc real-time đã đúng, mọi thứ sau chỉ là thêm pass.

---

## 2. Chi tiết từng milestone (task list)

### M0 — Scaffold + I/O  *(≈ Tuần 1)*
- [ ] `create-next-app` (App Router, TS, Tailwind, ESLint). Cấu hình `next.config` cho static export.
- [ ] Cài Zustand. Dựng `store/editorStore.ts` skeleton (image, sliders defaults, lut, actions `setSlider/reset`).
- [ ] Layout tối (`#111`) 2 cột: canvas trái + panel phải (spec §5). Mobile để sau (M5).
- [ ] `Dropzone.tsx`: drag&drop toàn màn hình + `<input type=file accept=image/*>` + paste Ctrl+V. Highlight viền khi kéo file vào.
- [ ] Decode ảnh: `createImageBitmap`; giữ **bản full-res** trong memory + tạo **preview ≤1600px cạnh dài**.
- [ ] `EditorCanvas.tsx`: khởi tạo WebGL2 context, vẽ ảnh preview ra canvas bằng 1 shader passthrough (fit-contain). Không hỗ trợ WebGL2 → hiện lỗi.
- [ ] `exportImage.ts`: `canvas.toBlob()` → download (JPEG q92 / PNG). Tạm export ảnh chưa chỉnh cho xong đường I/O.
- **DoD:** thả ảnh → thấy ảnh trên canvas → bấm Tải xuống được file.

### M1 — Xương sống real-time  *(≈ Tuần 1–2) ★ quan trọng nhất*
- [ ] `lib/gl/renderer.ts`: quản lý program, uniform, VAO (full-screen quad), texture, FBO ping-pong.
- [ ] `shaders/vertex.vert` + `shaders/color.frag`: brightness, contrast, temperature, tint, saturation (toàn ảnh). Đặt trong không gian phù hợp (temp/tint theo trục màu, saturation theo luma).
- [ ] `SliderControl.tsx`: label + value số + tick ở 0 với slider 2 chiều + double-click reset (spec §4.6, §5).
- [ ] Bind slider → store → uniform. Dựng **rAF render loop + cờ dirty** (mục 0.4).
- [ ] Đo FPS (overlay dev). Kéo 5 slider cùng lúc phải ≥60fps trên laptop.
- **DoD:** kéo mọi slider màu, preview đổi ngay lúc kéo, mượt, không render thừa.

### M2 — MediaPipe Face Landmarker  *(≈ Tuần 2)*
- [ ] Cài `@mediapipe/tasks-vision`. **Tự host** `face_landmarker.task` + wasm vào `/public/models/` (spec §7.1) — không phụ thuộc CDN.
- [ ] `lib/face/landmarker.ts`: init **1 lần** (lazy — chỉ khi thả ảnh đầu tiên, kèm progress). `detect(image)` trả landmarks.
- [ ] Chạy detect **1 lần lúc load ảnh**, lưu landmarks vào store. Không chạy lại khi kéo slider.
- [ ] Debug overlay: vẽ 478 điểm lên canvas để **kiểm chứng flip Y** đúng (mục 0.2). Xoá/ẩn sau khi xác nhận.
- [ ] Nhiều mặt: lưu mảng các bộ landmark.
- **DoD:** thả ảnh chân dung → chấm landmark nằm đúng trên mặt (không lộn ngược, không lệch).

### M3 — Skin mask + làm đẹp da  *(≈ Tuần 2–3) ★ rủi ro cao*
- [ ] `lib/face/skinMask.ts`: landmarks → polygon face-oval, đục mắt/lông mày/môi/lỗ mũi (Canvas2D, mục 0.3), union nhiều mặt, feather. → `maskTex`.
- [ ] `shaders/skin.frag`: nhận `imageTex`, `blurTex`, `maskTex` + uniform smooth/whiten/even.
  - [ ] **Smooth:** frequency separation (mục 0.5), blend theo mask.
  - [ ] **Whiten:** nâng L trong LAB + kéo nhẹ Cb/Cr về trung tính, chỉ vùng mask; **giới hạn cường độ trần** để không giả (spec §9).
  - [ ] **Even tone:** giảm variance màu cục bộ vùng da.
- [ ] Thêm pass Blur H/V (`blur.frag`) sinh `blurTex`, chỉ chạy khi smooth>0.
- [ ] Ghép vào pipeline: Blur → Skin → Color → screen.
- [ ] **(M3.5-opt)** `mask_refine.frag`: AND với YCbCr skin-tone nếu thấy lem sang tóc/nền.
- **DoD:** kéo Mịn/Trắng — chỉ da đổi; mắt, lông mày, tóc, viền mặt giữ nét; không biến dạng.

### M3.5 — Auto  *(≈ Tuần 3)*
- [ ] `lib/autoAdjust.ts`: đọc pixel vùng mask (downscale), tính độ sáng TB + độ lệch màu (histogram). Suy preset: Smooth ~35, Whiten 20–40 theo độ tối da, Even ~25, cân white balance (spec §4.2).
- [ ] Nút "⚡ Tự động" set giá trị vào store; sau đó vẫn kéo chỉnh tiếp bình thường.
- **DoD:** ảnh tối và ảnh sáng cho ra preset khác nhau, hợp lý, tự nhiên.

### M4 — Cinematic  *(≈ Tuần 3–4)*
- [ ] Chuẩn bị 6 file LUT PNG 3D (512×512, 64³) trong `/public/luts/` + `luts.json` (spec §4.4): Teal&Orange, Film Warm, Moody Dark, Clean Bright, Vintage Fade, B&W Soft.
- [ ] `shaders/lut.frag`: tra cứu 3D-LUT từ ảnh 512×512 (tile 64×64×64) + slider **cường độ** (mix gốc↔LUT) + **vignette** + **grain** nhẹ.
- [ ] `LutPicker.tsx`: grid thumbnail. Thumbnail = áp LUT lên ảnh preview thu nhỏ (hoặc ảnh mẫu).
- **DoD:** chọn LUT + chỉnh cường độ/vignette/grain → vibe cinematic, vẫn real-time.

### M5 — UX + edge case + responsive  *(≈ Tuần 4)*
- [ ] `CompareToggle.tsx`: press-and-hold xem ảnh gốc (bypass toàn bộ pass).
- [ ] Reset: từng slider (double-click, đã có ở M1) + "Reset all".
- [ ] **No-face:** MediaPipe không thấy mặt → disable nhóm slider Da + toast "Không phát hiện khuôn mặt — chỉ dùng chỉnh màu & cinematic" (spec §4.6). Nhóm màu & cine vẫn chạy.
- [ ] **Ảnh lớn/không hợp lệ:** cảnh báo >30MP, tự downscale; validate định dạng.
- [ ] **Mobile:** canvas trên, panel thành bottom-sheet có tab [Da|Màu|Cine] (spec §5).
- **DoD:** chạy tốt Chrome desktop + Chrome/Safari mobile; các edge case không crash.

### M6 — Export full-res + đóng Phase 1
- [x] Export: chạy **lại toàn bộ pass trên texture full-res** (không phải upscale preview) qua `GlRenderer.exportFullRes()` — tráo tạm base texture + FBO sang full-res, chạy `runProcessing(true)` + present (LUT/vignette/grain, `u_flip=0`), `readPixels` → canvas → `toBlob` → download. Mask/parts/warp tái dùng ở preview-res (sample theo UV → độc lập độ phân giải). `exportImage.ts` fallback passthrough nếu không có renderer.
- [x] Đối chiếu export vs preview: kernel cố định (blur, enhance unsharp) scale theo `detailScale = full/preview` để bán kính phủ cùng tỉ lệ ảnh → độ mịn/độ nét khớp preview.
- [~] iOS Safari: chưa chia tile — hiện **clamp** về `MAX_TEXTURE_SIZE` giữ tỉ lệ (đủ cho ≤30MP cap của decode trên GPU desktop; tile hoá để lại nếu cần >16MP trên iOS — spec §9).
- [x] **Kiểm chứng privacy:** toàn bộ chạy client-side, không API route/upload; export đọc từ FBO trong bộ nhớ. (Vẫn nên mở tab Network xác nhận thủ công — spec §6 DoD.)
- **DoD Phase 1 (spec §6):** kéo-thả/chọn ảnh chạy trên desktop+mobile; mọi slider real-time ≥30fps; làm đẹp chỉ ăn da; export full-res khớp preview; ảnh không rời trình duyệt.

---

## 3. Deep-dive các phần khó (tham chiếu khi code)

### 3.1 Multi-pass FBO
- 2 texture + 2 FBO để ping-pong. Helper `renderPass(program, inputTex, outputFBO|null)`; `null` = ghi ra màn hình.
- Quản lý danh sách pass động (bật/tắt theo slider) để bỏ pass không cần thiết.
- Dùng `RGBA8` cho preview; cân nhắc float texture nếu cần dải động cao ở LAB (thường không cần).

### 3.2 Skin mask — thứ tự thao tác
`fill face-oval trắng` → `destination-out các lỗ` → `feather blur` → (opt) `YCbCr AND` → upload `maskTex`.
Nhiều mặt: lặp vẽ trước khi feather. Da tối/ánh sáng khó: dựa polygon (chặt) + YCbCr (nới) + feather mạnh; slider da default=0 nên lỗi không lộ ngay (spec §9).

### 3.3 Làm mịn detail-preserving
Frequency separation trước (nhanh, dễ đúng). Nếu texture da "nhựa" quá thì chuyển bilateral/surface-blur. Luôn blend `mix(original, smoothed, smoothAmount * mask)`.

### 3.4 Export full-res
Mask độc-lập-độ-phân-giải (từ landmark normalized) ⇒ render lại ở kích thước full-res. Cùng chuỗi shader, chỉ đổi texture nguồn + kích thước FBO. Cẩn thận giới hạn `MAX_TEXTURE_SIZE` (iOS thấp) → chia tile nếu vượt.

---

## 4. Cấu trúc file (khớp spec §8) — checklist tạo
```
app/                    layout.tsx · page.tsx · globals.css
components/             EditorCanvas · Dropzone · ControlPanel · SliderControl · LutPicker · CompareToggle
lib/gl/                 renderer.ts · shaders/{vertex.vert,color.frag,skin.frag,blur.frag,lut.frag,mask_refine.frag}
lib/face/              landmarker.ts · skinMask.ts
lib/                    autoAdjust.ts · exportImage.ts
store/                  editorStore.ts
public/models/          face_landmarker.task + wasm
public/luts/            *.png + luts.json
```

---

## 5. Phase 2 — Open source + deploy (sau khi đóng P1)
- **Deploy:** `next build` → Vercel; header COOP/COEP nếu bật SIMD/threads; Lighthouse Perf ≥90 (lazy model, code-split panel).
- **Open source:** repo MIT; README EN+VI (demo GIF, sơ đồ pipeline §3, hướng dẫn chạy, hướng dẫn góp LUT = thêm 1 PNG + 1 dòng config); CONTRIBUTING; issue templates; GitHub Actions (lint+typecheck+build); ảnh demo Unsplash.
- **Nâng cấp (ưu tiên portfolio):** ① Undo/redo (Zustand middleware, snapshot mảng số) ② Preset user (localStorage + export/import .json) ③ PWA offline ④ Web Worker + OffscreenCanvas ⑤ Split-view kéo được. ⑥ *(cần serverless)* AI enhance — chỉ khi chấp nhận ảnh rời client + opt-in rõ.
- **DoD Phase 2 (spec §7.4):** URL Vercel chạy desktop+mobile; repo public đủ README/CONTRIBUTING/CI, ≥1 người ngoài chạy được; model tự host; privacy statement trong README.

---

## 5b. Nâng cấp nhận diện & mask (lộ trình bổ sung 07/2026)

Lộ trình CV nhiều tầng (object→face→landmark→segmentation) do chủ dự án đề xuất, chắt lọc lại theo ràng buộc 100% client-side:

- **R1 ✅ Nhận diện 2 tầng (small faces)** — thay cho bước object/person detection:
  BlazeFace detector (~0.2MB, tự host) quét **toàn khung + các ô 640px chồng lấn**
  (mặt nhỏ trở thành "to" so với ô) → NMS → với mỗi bbox, **crop phóng to → chạy
  FaceLandmarker trên crop → map tọa độ ngược**. Khử trùng lặp bằng centroid.
  Fix ảnh nhóm chụp rộng mà detect toàn khung bỏ sót. (`lib/face/landmarker.ts`)
- **R2 🔜 Skin mask bằng segmentation đa lớp** — thay polygon bằng MediaPipe
  ImageSegmenter `selfie_multiclass_256x256` (~16MB, lazy): phân lớp
  bg / tóc / **da-mặt** / **da-người** / quần áo → mask da thật (không lem tóc/áo/nền,
  gồm cả cổ/tay), vẫn đục lỗ mắt/môi từ landmark + feather như hiện tại.
- **R1b ✅ Đánh dấu thủ công + chọn mặt** — khi auto vẫn sót: nút **Face ID**
  bật mark-mode → bấm vào mặt bị thiếu → `detectFaceAt` crop quanh điểm click →
  landmark → thêm mặt (`addFace`, khử trùng bằng centroid). Mỗi mặt có **khung
  focus** (góc bracket kiểu `focus.png`); **bấm vào mặt → viền xanh lục** =
  đang chọn → mask **chỉ áp cho mặt đó** (bấm lại = quay về union tất cả).
  `computeDisplayRect` (fit+zoom+pan) dùng chung cho vẽ khung & hit-test click.
- **Bỏ qua có chủ đích:** instance segmentation (SAM2/Mask R-CNN) và scene graph —
  hiệu ứng áp **đồng nhất cho mọi vùng da (union mask)** nên không cần tách người
  A/B; các model đó quá nặng cho WASM/browser và trái nguyên tắc client-side.

**Định hướng tương lai (chủ dự án đề xuất, chưa làm):**
- **Tiền xử lý tăng nét (CNN sharpen)** trước khi detect để bắt mặt mờ/nhỏ tốt hơn.
  Bản nhẹ: unsharp-mask trên canvas (rẻ); bản nặng: model super-res WASM.
- **AI upscale (fill thêm pixel)** tăng độ phân giải vùng crop trước khi landmark
  (ESRGAN/Real-ESRGAN dạng tfjs/ONNX-web) — cải thiện landmark cho mặt rất nhỏ.
  Cả hai đều giữ nguyên tắc client-side; cân nhắc kích thước model vs lợi ích.

## 5c. Beauty pipeline đa vùng — parsing / analysis / makeup (đề xuất 07/07/2026)

Chủ dự án đề xuất pipeline kiểu Hypic đầy đủ: Detection → Landmark → Parsing →
Skin/Lighting Analysis → Makeup/Eye/Lip/Hair Enhancement → Diffusion Refinement.
Đánh giá khả thi theo ràng buộc **100% client-side, real-time, privacy-first**:

### Bảng khả thi (đối chiếu từng tầng đề xuất)

| Tầng đề xuất | Đề xuất gốc | Khả thi? | Cách làm trong GlowLens |
|---|---|---|---|
| Face Detection | YOLO / RetinaFace | ✅ **đã có** | BlazeFace 2 tầng + Face ID thủ công (§5b R1, R1b) |
| Face Landmark 468 | MediaPipe FaceMesh | ✅ **đã có** | FaceLandmarker **478 điểm** (đã gồm 10 điểm iris) |
| Face Parsing | BiSeNet (PyTorch) | ✅ thay thế | 2 nguồn ghép: **(a)** ImageSegmenter `selfie_multiclass` (~16MB, §5b R2) → da mặt / da người / tóc / áo / nền; **(b)** **part masks từ 478 landmark** → môi, mắt, lông mày, iris, răng, vùng má — không cần model thêm |
| Skin Analysis | brightness/oil/redness | ✅ | Đọc pixel dưới skin mask (downscale): mean luma, redness (a\* trong LAB), variance (đốm), specular ratio (bóng dầu). Mở rộng `autoAdjust` M3.5 |
| Lighting Analysis | direction/intensity | ⚠️ xấp xỉ | Chia mặt trái/phải/trên/dưới theo landmark, so mean luma → hướng sáng + phát hiện cháy sáng/đổ tối → feed vào Shadow Lift / Highlight Recovery. Model SH lighting thật = quá nặng, không cần |
| Makeup Rendering | foundation/blush/eyeshadow/eyeliner/lipstick | ✅ | Part masks + 1 pass `makeup.frag`: lipstick (blend màu giữ luminance + gloss), blush (gradient tại má), eyeshadow (mí), eyeliner (curve theo lash line). Identity-at-zero |
| AI Skin Retouch | U-Net / GAN / Diffusion | ⚠️ một phần | Mainline = frequency-separation shader (M3, đã có). Model ONNX nhỏ (onnxruntime-web + WebGPU) = **experimental, để sau**, chỉ khi <10MB + <500ms |
| Tone filter skin-only | "Korean Tone" | ✅ | Mở rộng skin pass: sat/hue/luma shift **chỉ trong mask da** — đã có sẵn hạ tầng uniform |
| Eye Enhancement | iris/sclera/catchlight | ✅ | Landmark iris (468–477) → mask iris + sclera. Shader: contrast iris, trắng sclera (có trần), sharpen cục bộ |
| Hair Enhancement | shine/texture/flyaway | ✅ một phần | Hair mask từ segmenter → shine/contrast. **Flyaway removal ❌** (cần generative) |
| Diffusion Refinement | SDXL/Flux/LoRA | ❌ **loại** | Model diffusion ≥1GB, vài giây–phút/frame, phá real-time + client-side. **Mục đích** (viền lem, mép tóc, chuyển màu mượt) đạt bằng **guided filter refine mask theo ảnh gốc + feather thích ứng** — 1 shader pass |

> Nguyên tắc giữ nguyên: nặng chạy **1 lần lúc load** (detect, parse, analysis);
> kéo slider chỉ đổi uniform. Mỗi pass mới là per-pixel, rẻ; masks sinh 1 lần.

### Tech stack thêm mới
- **MediaPipe ImageSegmenter** `selfie_multiclass_256x256.tflite` (~16MB) — cùng lib
  `@mediapipe/tasks-vision`, thêm model vào `scripts/fetch-mediapipe.mjs`, lazy-load.
- **Không thêm dependency npm nào khác.** Không YOLO/BiSeNet/PyTorch/diffusion.
- Part masks đóng gói **3 texture RGB** (alpha giữ 255 để tránh bẫy premultiply khi upload):
  tex A (môi, hốc mắt, iris), tex B (má-blush, mày, răng), tex C (mí phấn mắt, kẻ mắt).
  Segmentation skin/hair là 2 canvas riêng. Sinh bằng Canvas2D từ landmark + segmenter.
- *(experimental, chưa cam kết)* `onnxruntime-web` cho spot-retouch nếu tìm được model <10MB.

### Milestones B1–B5 — **✅ đã triển khai** (07/07/2026)

- **B1 — Face parsing hợp nhất ✅** *(R2 + part masks)*
  - [x] `lib/face/segmenter.ts`: ImageSegmenter lazy singleton → canvas skin (mặt+người) & hair ở preview-res.
  - [x] `lib/face/landmarkRings.ts` (chung) + `lib/face/partMasks.ts`: landmark → môi (flesh=ngoài−trong), mắt, iris, răng, mày, má, mí, kẻ mắt → 3 texture RGB.
  - [x] Skin mask tinh chỉnh: polygon **× segmentation skin** (multiply) cắt lem tóc/áo/nền, gồm cả cổ; fallback polygon nếu segmenter lỗi.
  - [x] Debug overlay `PartsOverlay.tsx` (toggle "Vùng") tô màu từng vùng. *(guided-filter refine gộp vào bước multiply thay cho pass riêng — đủ tốt; pass shard riêng để sau nếu cần.)*
- **B2 — Skin + Lighting analysis ✅**
  - [x] `lib/analysis/skinStats.ts` (`analyzeFace`): luma/redness/variance/specular + hướng sáng + shadow/highlight clip dưới mask (sample 160px).
  - [x] Slider mới: **Nâng vùng tối** (`shadowLift`), **Cứu vùng sáng** (`highlightRecovery`) — color pass; **Giảm đỏ** (`redness`) — skin pass. Đều identity-at-zero.
  - [x] `lib/autoAdjust.ts` + nút **⚡ Tự động** set preset từ stats (chỉ khi có mặt).
- **B3 — Eye / Lip / Hair enhancement ✅**
  - [x] `enhance.frag` (1 pass): iris sharpen+contrast, sclera+răng whiten (trần), lip sat+định hình, hair contrast+sheen.
  - [x] Nhóm "Chi tiết": Mắt / Môi / Tóc (0–100, default 0).
- **B4 — Makeup rendering ✅**
  - [x] `makeup.frag`: lipstick (giữ luminance + gloss), blush, eyeshadow, eyeliner — cường độ + màu riêng từng thành phần; răng bị đục khỏi mask môi.
  - [x] `MakeupControls.tsx`: swatch màu + slider cường độ; state `makeup` trong store.
- **B5 — Preset filter tổng hợp ✅** *(kiểu "Trang điểm tone Hàn")*
  - [x] `lib/presets.ts`: 1 preset = slider (da+chi tiết+ánh sáng+màu) + makeup + LUT. 4 preset: Tone Hàn Pastel, Film Ấm, Studio Sạch, Điện ảnh Trầm.
  - [x] `PresetPicker.tsx`: grid card; áp preset = reset rồi set store, sau đó chỉnh tiếp tự do.
  - **Ghi chú:** dùng catalog TS (`lib/presets.ts` / `lib/luts.ts`) làm nguồn thay `*.json` runtime để type-safe + tránh fetch; `public/luts/luts.json` giữ làm manifest cho người đóng góp.

**Thứ tự pipeline render** (`lib/gl/renderer.ts`): blur → skin → **enhance → makeup** → color →
**warp** (G1, §5d) → **cinematic present** (LUT+vignette+grain, nơi duy nhất flip-Y để hiển thị + letterbox/zoom/pan).
Mỗi pass identity-at-zero, bỏ qua khi input trung tính. Nặng (detect/parse/analysis) chạy 1 lần lúc load.

**Loại bỏ có chủ đích (ghi để không bàn lại):** Diffusion refinement (SDXL/Flux/LoRA),
GAN skin retouch, flyaway removal, YOLO/RetinaFace, BiSeNet server-side — hoặc quá nặng
cho browser hoặc trùng chức năng với giải pháp shader đã chọn. Nếu Phase 2+ muốn AI nặng:
serverless **opt-in rõ ràng** (ảnh rời client phải được user đồng ý) — xem §5.

## 5d. Geometry warp + AI sinh ảnh — milestones G1–G3 (chốt 07/07/2026)

Chủ dự án chốt hướng: chỉnh **hình học khuôn mặt** (mũi/mắt/mặt/cằm) thuần client
trước, sau đó thêm AI theo mô hình **BYOK (Bring Your Own Key)**. Nguyên tắc phân
vai — AI có **hai vai trò tách biệt**, không nhầm lẫn:

- **Vai trò A — Vision Advisor** (ảnh vào → JSON ra): phân tích, đề xuất slider,
  chấm điểm. Mọi VLM làm được: Gemini / GPT-4o / Claude / **Ollama local**
  (Qwen2.5-VL, Llama 3.2 Vision, InternVL3, Gemma 3 Vision).
- **Vai trò B — Pixel Generation** (ảnh + mask + prompt → ảnh mới): chỉ model
  sinh ảnh làm được: **Gemini 2.5 Flash Image (default)**, OpenAI gpt-image-1,
  hoặc **Stable Diffusion local** (ComfyUI/A1111 API). **Claude & Ollama ❌**
  (vision-in only, không sinh pixel).

### G1 — Geometry warp thuần client ✅ *(không cần AI/key)*

Warp field cục bộ kiểu liquify, **inverse mapping trong 1 fragment pass** —
không cần mesh tam giác thật: mỗi field = (tâm, bán kính, hướng, cường độ) sinh
từ landmark 478 điểm; shader cộng dồn offset rồi sample ngược. Đủ cho mọi tính
năng slider-driven; mesh warp thật chỉ cần khi kéo tự do (để sau).

- [x] `lib/gl/shaders/warp.ts` — `WARP_FRAG`: loop ≤64 field (vec4 ×2/field),
  2 loại: **radial** (to/nhỏ vùng — mắt) & **shift** (đẩy nội dung — mũi/hàm/cằm).
  Khoảng cách tính trong không gian aspect-corrected → field tròn trên ảnh thật.
  Falloff `(1−t²)²` mượt về 0 ở mép. Identity khi count=0.
- [x] `lib/face/warpFields.ts` — landmark + slider → packed fields. Cường độ tỉ lệ
  theo kích thước mặt (faceW/noseW/eyeW…) → mặt to nhỏ biến dạng tương xứng.
  Điểm neo: iris centroid (mắt), ala 129/358 (mũi), oval 58/288·172/397·136/365
  (hàm), 149/378+152 (cằm V), trục mặt 10→152.
- [x] 5 slider mới nhóm **"Hình dáng"**: To mắt / Thon mũi / Nâng mũi / Thon mặt /
  Cằm V-line (`eyeSize noseSlim noseLift faceSlim chinV`, 0..100, default 0).
- [x] Vị trí pass: **cuối chuỗi image-res** (blur→skin→enhance→makeup→color→**warp**
  →present) — mask/part mask được tiêu thụ *trước* khi pixel bị dịch chuyển nên
  không bao giờ lệch; warp theo mặt đang chọn (`facesInUse`, giống mask).
- **DoD:** kéo slider hình dáng real-time; mặt/mũi/mắt/cằm đổi dáng tự nhiên,
  không răng cưa; chỉ mặt được chọn đổi khi chọn 1 mặt; các pass khác không lệch.

### G2 — AI Vision Advisor (BYOK, rủi ro thấp) 🔜

- [ ] `lib/ai/keyVault.ts`: key theo provider trong **localStorage** (không bao giờ
  vào repo/bundle — static export không có backend nên **không thể ship key chung**).
  Pool nhiều key/provider, xoay vòng khi 429 (free tier AI Studio giới hạn chặt).
- [ ] `lib/ai/registry.ts` + `lib/ai/providers/{gemini,openai,anthropic,ollama}.ts`:
  interface `analyze(image, prompt): Promise<JSON>`; capability flags
  `{advisor, pixelGen}`; UI chỉ hiện provider có capability phù hợp.
  Default advisor = **Gemini** (gọi thẳng từ browser OK). Lưu ý CORS: Anthropic cần
  header `anthropic-dangerous-direct-browser-access: true`; Ollama cần `OLLAMA_ORIGINS`.
- [ ] Settings panel nhập key + chọn default provider từng vai trò.
- [ ] Tính năng đầu: **Auto thông minh** — gửi crop mặt (không phải nguyên ảnh) →
  VLM trả JSON đề xuất slider → user xem/áp. **Opt-in từng lần + cảnh báo** rõ
  "ảnh sẽ được gửi tới <provider>" (phá cam kết ảnh-không-rời-máy nên phải tường minh).
  Đường local-only (Ollama) giữ nguyên cam kết privacy.
- **DoD:** không có key → app y như cũ; có key → Auto AI trả preset hợp lý;
  Network tab không có request ảnh nào ngoài lúc user bấm đồng ý.

### G3 — AI Pixel Refinement (opt-in, rủi ro cao) 🔜

- [ ] `editImage(image, mask, prompt): Promise<Blob>` cho provider có `pixelGen`
  (Gemini 2.5 Flash Image default; SD local qua ComfyUI/A1111 cho privacy tuyệt đối).
- [ ] Chỉ gửi **crop vùng cần sửa + mask** (tận dụng `partMasks`/`skinMask` sẵn có),
  nhận kết quả → **composite về ảnh gốc phía client** (blend theo mask + match màu
  mép — phần khó nhất: căn màu/độ phân giải giữa crop trả về và ảnh gốc).
- [ ] Use case: tái tạo texture sau warp mạnh, sửa vùng da lỗi, mí mắt.
  Luôn opt-in từng lần, preview before/after trước khi áp.
- **DoD:** vùng sửa liền mạch với ảnh gốc (không lệch màu/viền); từ chối/timeout
  không phá state; toàn bộ đường đi của ảnh hiển thị rõ cho user.

---

## 5e. Cuộn khi zoom + Lưu/Hoàn tác từng người (chốt 08/07/2026)

Hai cải thiện UX do chủ dự án đề xuất khi làm ảnh nhiều người:

### Cuộn (pan) khi phóng to ✅
- Con lăn/trackpad: **zoom 1× hoặc giữ Ctrl/⌘ → phóng to** (1×–8×); **đã zoom, cuộn
  thường → pan** trên/dưới/trái/phải (`EditorCanvas.onWheel`). Kéo chuột để pan vẫn
  giữ nguyên. Cuộn xuống/phải hé phần dưới/phải của ảnh (dấu đã căn theo `computeDisplayRect`).
- Không thêm scrollbar DOM — pan qua wheel + drag là đủ; clamp pan nằm ở present pass.

### Lưu / Hoàn tác từng người (commit + bake) ✅
Trước đây chỉ có **một** bộ slider/makeup toàn cục; chọn mặt chỉ đổi *mask*. Để chỉnh
từng người độc lập, thêm mô hình **commit (bake)**:
- **Nút "✓ Lưu mặt này"** → `GlRenderer.bakeFacePasses()` chạy skin→enhance→makeup→warp
  (KHÔNG color/cinematic — đó là hiệu ứng toàn ảnh, áp 1 lần), `readPixels` FBO cuối →
  canvas → `ImageBitmap` → thành **base mới**. Reset 12 slider nhóm mặt (`FACE_SLIDER_KEYS`)
  + makeup về 0, giữ nguyên color/cinematic. Đẩy state cũ vào **undo stack** (cap 8).
- **Nút "↶ Hoàn tác"** → `undoCommit()` khôi phục base + toàn bộ param của lần lưu trước.
- **Định hướng bake:** FBO trung gian ở orientation "thô" (lật khi hiển thị ở present pass,
  `lut.ts` dòng `1.0 - v_uv.y`). `readPixels` đọc bottom-up + `putImageData` ghi top-down →
  **tự khớp thành upright, không cần lật tay**. Base mới upload cùng convention như ảnh gốc.
- **Renderer ↔ UI:** nút nằm ngoài canvas nên gọi renderer qua `lib/gl/rendererHandle.ts`
  (ref module tới instance duy nhất); set param bằng `lib/gl/applyState.ts` (dùng chung
  với rAF loop) để bake khớp đúng những gì đang hiển thị.
- **Giới hạn đã biết:** (1) ~~`fullBitmap` không bake → export full-res vẫn là M6~~ ✅ **M6 xong**:
  `exportFullRes()` replay toàn bộ pass ở full-res khi xuất, khớp preview. (2) Sau khi bake **warp**, landmark
  của mặt đó lệch nhẹ so với pixel đã dịch — chỉnh lại *đúng mặt đó* sau commit có thể hơi
  lệch mask; chuyển sang người khác thì không ảnh hưởng. Chấp nhận, không re-detect mỗi commit.

### Slider "Sáng da" — relight tự nhiên, giữ texture ✅ *(08/07/2026)*

Chủ dự án đề xuất pipeline "da nhiều lớp" (parsing → analysis → frequency separation →
dynamic smoothing → tone mapping → highlight preservation). Đối chiếu: parsing (B1),
analysis (B2), frequency separation + even tone (M3) **đã có**; phần mới thực sự là
**làm sáng trên lớp low-frequency**:

- `u_brighten` trong `skin.frag`: gain tính từ **luma của blur** (low-freq, texture-free)
  chứ không phải luma pixel → lỗ chân lông tối nhận cùng gain với da quanh nó =
  **texture sống sót** (đúng tinh thần frequency separation / FabSoften).
- **Shadow-boost** (vùng tối ×~1.7 midtone) = đều ánh sáng như được relight;
  **rolloff** `smoothstep(0.6→0.95)` = giữ specular highlight, không cháy (Bước 7 đề xuất).
- **Nhân** (multiplicative) thay vì cộng trắng → giữ tỉ lệ chroma, không bạc màu —
  khác "Trắng da" (đổi sắc tố). Auto ưu tiên brighten trước whiten cho mặt tối.
- Thuộc `FACE_SLIDER_KEYS` → bake theo từng người như các slider da khác.
- **Bỏ qua có chủ đích** (ghi để không bàn lại): blemish inpainting & wavelet/diffusion
  texture restoration — cần generative model, đã loại ở §5c; nếu làm sẽ là G3 (AI opt-in).
  Dynamic smoothing per-region (má≠trán≠mũi) khả thi bằng part masks — ứng viên nâng cấp sau.

## 6. Bảng rủi ro thao tác khi code (rút từ spec §9)
| Rủi ro | Xử lý ngay trong code |
|---|---|
| Bilateral chậm GPU yếu | Cap 1600px; approximation 2-pass; giảm kernel khi FPS<30 |
| Mask lem tóc/nền | Polygon chặt + YCbCr nới + feather mạnh; da default=0 |
| iOS Safari giới hạn texture | Cap preview 1600px; export chia tile khi >16MP |
| Model ~5MB chậm first load | Lazy-load khi thả ảnh đầu + progress bar |
| Trắng da quá tay trông giả | Giới hạn cường độ trần thuật toán; giữ Cb/Cr trong dải da |

---

## 7. Bắt đầu ngay — Sprint 0
```bash
# tại e:/Personal_Project/GlowLens
npx create-next-app@latest . --ts --tailwind --eslint --app --src-dir=false --import-alias "@/*"
npm i zustand @mediapipe/tasks-vision
git init && git add -A && git commit -m "chore: scaffold GlowLens"
```
Sau scaffold, làm theo thứ tự **M0 → M1** trước tiên (I/O + xương sống real-time). Đừng động vào MediaPipe/mask cho tới khi kéo slider màu đã mượt 60fps.

---
*Tiêu chí thành công tổng thể (spec §10): ảnh qua Auto + tinh chỉnh nhẹ trông tự nhiên hơn filter app phổ thông; độ trễ slider→preview ≈0 (<16ms/frame); thể hiện CV client-side + GPU shader + FE sạch + privacy-first.*
