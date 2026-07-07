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
| **M0** | Scaffold + I/O | Next.js chạy, kéo-thả ảnh hiện lên canvas WebGL, export ra file | Thấp |
| **M1** | Xương sống real-time | 5 slider màu → uniform → rAF render, mượt 60fps | **Cao** (nền tảng) |
| **M2** | MediaPipe landmark | Thả ảnh → detect 478 landmark, vẽ debug overlay đúng vị trí | TB |
| **M3** | Skin mask + làm đẹp da | Mịn/trắng/đều màu chỉ ăn vùng da, mắt-tóc giữ nét | **Cao** |
| **M3.5** | Auto | 1 nút phân tích histogram da → set preset hợp lý | TB |
| **M4** | Cinematic | LUT picker + 6 preset + vignette + grain | TB |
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
- [ ] Export: chạy **lại toàn bộ pass trên texture full-res** (không phải upscale preview). Sinh mask ở full-res (hoặc upscale). → `toBlob` → download.
- [ ] iOS Safari: nếu ảnh >16MP, cân nhắc chia tile khi export (spec §9).
- [ ] Đối chiếu export vs preview: cùng thông số phải cho kết quả nhất quán.
- [ ] **Kiểm chứng privacy:** mở tab Network, xác nhận không có request nào chứa ảnh (spec §6 DoD).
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
