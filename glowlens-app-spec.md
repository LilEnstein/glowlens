# App Spec — GlowLens (working title)
### Ứng dụng làm đẹp ảnh chân dung kiểu Hypic — Web app, xử lý 100% client-side

**Phiên bản:** 1.0 · **Ngày:** 06/07/2026 · **Tác giả:** Sang Nguyen

---

## 1. Tổng quan & Định vị

GlowLens là web app chỉnh sửa ảnh chân dung, lấy cảm hứng từ Hypic (ByteDance): **làm sáng, mịn da, cân màu, tạo vibe cinematic** — nhưng khác biệt ở chỗ **giữ tối đa cấu trúc khuôn mặt**, không "gọt mặt", không biến dạng.

Nguyên tắc cốt lõi tạo nên độ "chân thực kiểu Hypic":

1. **Skin-aware processing** — mọi hiệu ứng làm đẹp (mịn, trắng) chỉ áp lên vùng da được phân đoạn bằng face landmark + skin mask, không áp lên toàn ảnh. Mắt, lông mày, môi, tóc, viền mặt giữ nguyên độ nét.
2. **Detail-preserving smoothing** — làm mịn bằng kỹ thuật frequency separation / bilateral filter (giữ texture da ở mức nhẹ) thay vì Gaussian blur thô.
3. **Xử lý hoàn toàn trên trình duyệt** — WebGL shader + MediaPipe WASM. Không upload ảnh lên server → preview real-time khi kéo slider, riêng tư tuyệt đối, deploy tĩnh được lên Vercel.

**Quyết định kiến trúc quan trọng nhất:** không có backend xử lý ảnh. Yêu cầu "giao diện cập nhật mỗi khi kéo nút" loại trừ mô hình gửi ảnh lên server (độ trễ 200ms–2s mỗi lần kéo). Toàn bộ pipeline chạy client-side, và nhờ vậy Phase 1 (localhost) và Phase 2 (Vercel) dùng **chung một codebase**, chỉ khác lệnh build/deploy.

---

## 2. Tech Stack

| Lớp | Công nghệ | Lý do |
|---|---|---|
| Framework | **Next.js 15 (App Router) + TypeScript** | Quen thuộc với stack của bạn, deploy Vercel 1 lệnh, static export được |
| Styling | **Tailwind CSS** | Nhanh, nhất quán |
| State | **Zustand** | Store nhẹ cho slider values + edit history, bạn đã dùng ở BrainGrid |
| Face detection | **MediaPipe Face Landmarker (WASM, @mediapipe/tasks-vision)** | 478 landmarks, chạy ~30–60ms/ảnh trên trình duyệt, không cần server |
| Xử lý ảnh | **WebGL2 fragment shaders (viết tay, không dùng lib)** | Chỉ WebGL đủ nhanh cho real-time; tự viết shader cũng là điểm cộng portfolio |
| Fallback | Canvas 2D (chỉ hiển thị lỗi "trình duyệt không hỗ trợ WebGL2") | WebGL2 phủ >97% trình duyệt hiện nay |
| Export | Canvas `toBlob()` → download JPEG/PNG | Client-side hoàn toàn |

**Không dùng backend, không database, không auth ở cả 2 phase.** Nếu sau này muốn thêm tính năng AI nặng (inpainting, AI enhance) mới cân nhắc serverless function — ghi ở mục Phase 2+.

---

## 3. Pipeline xử lý ảnh (kiến trúc lõi)

```
Ảnh gốc (File/Blob)
  │
  ├─ (1) Decode + downscale preview ────────► texture PREVIEW (max 1600px cạnh dài)
  │        giữ ảnh gốc full-res trong memory để export
  │
  ├─ (2) MediaPipe Face Landmarker ─────────► 478 landmarks / khuôn mặt
  │        chạy 1 LẦN DUY NHẤT khi load ảnh (không chạy lại khi kéo slider)
  │
  ├─ (3) Sinh SKIN MASK ────────────────────► texture MASK (grayscale)
  │        - polygon từ face-oval landmarks, TRỪ vùng mắt/lông mày/môi/lỗ mũi
  │        - refine bằng skin-tone thresholding trong không gian màu YCbCr
  │        - feather mép mask (Gaussian trên mask) để hiệu ứng tan mượt
  │
  └─ (4) RENDER PASS (WebGL, chạy lại mỗi frame khi slider thay đổi)
           uniform inputs: 8 giá trị slider + texture ảnh + texture mask
           Pass A (skin-only, blend theo mask):
             smoothing  → bilateral/guided filter approximation trong shader
             whitening  → nâng L trong không gian LAB, chỉ vùng mask
             evenness   → giảm chênh lệch màu cục bộ vùng da
           Pass B (toàn ảnh):
             brightness / contrast / temperature / tint / saturation
           Pass C (cinematic):
             LUT 3D (texture .png 512×512) + vignette + film grain nhẹ
  │
  └─ (5) Export: chạy lại pass 4 trên ảnh FULL-RES → toBlob → download
```

**Vì sao real-time được:** bước nặng (face detection, sinh mask) chỉ chạy 1 lần lúc load ảnh. Khi kéo slider chỉ cập nhật `uniform` và re-render — GPU render 1 frame 1600px mất ~2–8ms → 60fps thoải mái. Slider bind qua `requestAnimationFrame` (render tối đa 1 lần/frame, không render mỗi event `input`).

---

## 4. Tính năng & Sliders

### 4.1 Nhóm "Làm đẹp da" (áp theo skin mask)

| Slider | Range | Default | Kỹ thuật |
|---|---|---|---|
| **Làm mịn da** (Smooth) | 0–100 | 0 | Bilateral filter approximation, blend high-freq texture theo cường độ |
| **Làm trắng / sáng da** (Whiten) | 0–100 | 0 | Nâng kênh L (LAB) + kéo nhẹ Cb/Cr về trung tính, chỉ vùng mask |
| **Đều màu da** (Even tone) | 0–100 | 0 | Giảm variance màu cục bộ vùng da (mờ vết đỏ, thâm nhẹ) |

### 4.2 Nút "Tự động" (Auto)

- 1 nút bấm, phân tích histogram vùng da (độ sáng trung bình, độ lệch màu) rồi set preset: Smooth 35, Whiten 20–40 tùy độ tối của da, Even 25, cân lại white balance.
- Sau khi Auto, mọi slider vẫn kéo chỉnh tiếp được (Auto chỉ set giá trị khởi điểm, không phải chế độ riêng).

### 4.3 Nhóm "Ánh sáng & Màu" (toàn ảnh)

| Slider | Range | Default |
|---|---|---|
| Độ sáng (Brightness) | −100 → +100 | 0 |
| Tương phản (Contrast) | −100 → +100 | 0 |
| Nhiệt độ màu (Temperature) | −100 (lạnh) → +100 (ấm) | 0 |
| Tint (Green–Magenta) | −100 → +100 | 0 |
| Bão hòa (Saturation) | −100 → +100 | 0 |

### 4.4 Nhóm "Cinematic"

- **Chọn LUT preset** (dạng thumbnail grid, 6–8 preset ship sẵn): Teal & Orange, Film Warm, Moody Dark, Clean Bright, Vintage Fade, B&W Soft.
- **Slider cường độ LUT** 0–100 (mix giữa ảnh gốc và ảnh qua LUT).
- **Vignette** 0–100, **Grain** 0–100.
- LUT lưu dạng ảnh PNG 3D-LUT (512×512, 64³) trong `/public/luts/` — cộng đồng dễ đóng góp preset mới ở Phase 2.

### 4.5 Upload & I/O

- **Drag & drop** vào dropzone toàn màn hình (highlight viền khi kéo file vào) + **nút "Chọn ảnh"** mở file picker (`<input type="file" accept="image/*">`).
- Trên mobile: `accept="image/*"` tự mở gallery/camera của thiết bị.
- Hỗ trợ JPEG/PNG/WebP, tối đa ~30MP (cảnh báo nếu lớn hơn, tự downscale).
- Paste từ clipboard (Ctrl+V) — nice-to-have, dễ làm.
- **Export:** nút "Tải xuống", chọn JPEG (quality 92) hoặc PNG, render trên ảnh full-res.

### 4.6 UX bắt buộc có

- **So sánh trước/sau:** giữ nút (press-and-hold) để xem ảnh gốc; hoặc split view kéo thanh chia.
- **Reset:** từng slider (double-click vào slider) và toàn bộ (nút Reset all).
- **Xử lý ảnh không có mặt người:** MediaPipe không tìm thấy mặt → disable nhóm slider da + toast "Không phát hiện khuôn mặt — chỉ dùng được chỉnh màu & cinematic". Các nhóm còn lại hoạt động bình thường.
- **Nhiều khuôn mặt:** áp skin mask cho tất cả các mặt phát hiện được (union mask). Chỉnh riêng từng mặt = out of scope.

---

## 5. Giao diện (layout)

```
┌──────────────────────────────────────────────────────┐
│  Logo · GlowLens          [Ảnh mới] [So sánh] [Tải ⬇] │
├───────────────────────────────┬──────────────────────┤
│                               │  ⚡ Tự động            │
│                               │  ── DA ──────────     │
│                               │  Mịn da     ●──── 35  │
│        CANVAS PREVIEW         │  Trắng da   ──●── 20  │
│      (WebGL, fit-contain)     │  Đều màu    ●──── 0   │
│                               │  ── MÀU ─────────     │
│   [chưa có ảnh: dropzone      │  Sáng / Tương phản /  │
│    "Kéo thả ảnh vào đây       │  Nhiệt độ / Tint /    │
│     hoặc bấm để chọn"]        │  Bão hòa              │
│                               │  ── CINEMATIC ───     │
│                               │  [LUT thumbnails]     │
│                               │  Cường độ / Vignette  │
└───────────────────────────────┴──────────────────────┘
Mobile: canvas trên, panel slider thành bottom sheet với tab [Da|Màu|Cine]
```

- Theme tối (nền `#111`) để ảnh nổi bật, giống các app chỉnh ảnh chuyên nghiệp.
- Slider hiển thị giá trị số, có tick ở 0 với slider hai chiều.
- Mỗi thao tác kéo slider → preview cập nhật **ngay trong lúc kéo** (không đợi thả tay).

---

## 6. Phase 1 — Localhost MVP

**Mục tiêu:** app chạy `npm run dev` trên máy, đầy đủ pipeline lõi, đủ demo được.

**Scope (theo thứ tự triển khai):**

1. **Tuần 1 — Khung + I/O:** scaffold Next.js + TS + Tailwind + Zustand; dropzone + file picker + hiển thị ảnh lên canvas WebGL; export JPEG/PNG.
2. **Tuần 1–2 — Chỉnh màu toàn ảnh:** viết fragment shader cho brightness/contrast/temperature/tint/saturation; bind slider → uniform → rAF render loop. *(Milestone: kéo slider mượt 60fps — xương sống real-time xong.)*
3. **Tuần 2–3 — Skin pipeline:** tích hợp MediaPipe Face Landmarker; sinh skin mask (polygon + YCbCr refine + feather); shader smoothing/whitening/even-tone blend theo mask; nút Auto.
4. **Tuần 3–4 — Cinematic + UX:** LUT loader + 6 preset + vignette + grain; so sánh trước/sau; reset; responsive mobile; xử lý edge case (không có mặt, ảnh quá lớn).

**Definition of Done Phase 1:**
- [ ] Kéo thả / chọn ảnh từ thiết bị hoạt động trên Chrome desktop + Chrome/Safari mobile
- [ ] Mọi slider cập nhật preview ngay khi kéo, không giật (≥30fps trên laptop phổ thông)
- [ ] Làm mịn/trắng chỉ tác động vùng da, mắt–tóc–viền mặt giữ nét, không biến dạng
- [ ] Export ảnh full-res đúng với preview
- [ ] Ảnh không rời khỏi trình duyệt (kiểm chứng: tab Network không có request chứa ảnh)

**Out of scope Phase 1:** reshape khuôn mặt, makeup ảo, xóa vật thể, AI enhance, batch edit, undo/redo history nhiều bước (chỉ cần reset), lưu project.

---

## 7. Phase 2 — Open Source + Deploy Online

**Mục tiêu:** cùng codebase, publish lên GitHub và deploy Vercel để ai cũng dùng được.

### 7.1 Deploy (nhỏ, vì kiến trúc đã static)
- `next build` (static export hoặc SSR mặc định đều được) → **Vercel**, custom domain nếu muốn.
- Copy WASM + model MediaPipe (~3–5MB) vào `/public/models/` và load từ same-origin (tránh phụ thuộc CDN, tránh lỗi CORS); cấu hình header `Cross-Origin-Embedder-Policy`/`Cross-Origin-Opener-Policy` nếu bật SIMD/threads.
- Lazy-load model: chỉ tải khi người dùng thả ảnh đầu tiên, kèm progress indicator.
- Lighthouse: mục tiêu Performance ≥ 90 (ảnh model lazy, code-split panel).

### 7.2 Open source
- Repo GitHub public, license **MIT**.
- `README.md` (EN, kèm bản VI): demo GIF, kiến trúc pipeline (dùng lại sơ đồ mục 3), hướng dẫn chạy local, hướng dẫn **đóng góp LUT preset mới** (chỉ cần thêm 1 file PNG + 1 dòng config — đường contribution dễ nhất).
- `CONTRIBUTING.md`, issue templates, GitHub Actions CI (lint + typecheck + build).
- Ảnh demo dùng ảnh có license rõ ràng (Unsplash) — không dùng ảnh cá nhân.

### 7.3 Nâng cấp tính năng (chọn lọc, ưu tiên theo giá trị portfolio)
1. **Undo/redo history** (Zustand middleware, lưu snapshot slider values — rẻ vì chỉ là mảng số).
2. **Preset người dùng:** lưu bộ giá trị slider vào `localStorage`*, export/import file `.json` để chia sẻ.
3. **PWA** (installable, offline sau lần tải đầu) — hợp với tính chất "ảnh không rời máy".
4. **Web Worker + OffscreenCanvas:** chuyển render khỏi main thread nếu cần mượt hơn trên máy yếu.
5. **So sánh split-view kéo được** thay cho press-and-hold.
6. *(2+, cần serverless)* AI enhance / xóa vật thể qua API — chỉ làm nếu chấp nhận ảnh rời client; phải có opt-in rõ ràng.

*\*Lưu ý: preset là dữ liệu app thật khi deploy — localStorage dùng bình thường trên Vercel (hạn chế chỉ áp dụng với artifact preview trong Claude).*

### 7.4 Definition of Done Phase 2
- [ ] URL public trên Vercel, hoạt động trên desktop + mobile
- [ ] Repo public với README/CONTRIBUTING/CI, ≥1 người ngoài chạy được theo hướng dẫn
- [ ] Model tự host, app hoạt động không phụ thuộc CDN bên thứ ba
- [ ] Privacy statement trong README: "ảnh của bạn không bao giờ rời khỏi trình duyệt"

---

## 8. Cấu trúc thư mục

```
glowlens/
├── app/
│   ├── layout.tsx / page.tsx / globals.css
├── components/
│   ├── EditorCanvas.tsx        # WebGL canvas + render loop
│   ├── Dropzone.tsx            # kéo thả + file picker + paste
│   ├── ControlPanel.tsx        # panel phải / bottom sheet
│   ├── SliderControl.tsx       # slider + label + value + double-click reset
│   ├── LutPicker.tsx           # grid thumbnail preset
│   └── CompareToggle.tsx
├── lib/
│   ├── gl/
│   │   ├── renderer.ts         # setup WebGL2, texture, framebuffer, passes
│   │   └── shaders/            # color.frag, skin.frag, lut.frag, vertex.vert
│   ├── face/
│   │   ├── landmarker.ts       # wrapper MediaPipe (init 1 lần, detect)
│   │   └── skinMask.ts         # landmarks → mask texture (polygon+YCbCr+feather)
│   ├── autoAdjust.ts           # phân tích histogram → preset Auto
│   └── exportImage.ts          # render full-res → toBlob
├── store/
│   └── editorStore.ts          # Zustand: image, sliders, lut, history
├── public/
│   ├── models/                 # face_landmarker.task + wasm
│   └── luts/                   # *.png 3D-LUT + luts.json
└── package.json · tsconfig · tailwind.config
```

---

## 9. Rủi ro & Giảm thiểu

| Rủi ro | Mức | Giảm thiểu |
|---|---|---|
| Bilateral filter trong shader chậm trên GPU yếu | TB | Preview cap 1600px; dùng approximation 2-pass; giảm kernel khi FPS < 30 |
| Skin mask lem sang tóc/nền với da tối hoặc ánh sáng khó | TB | Kết hợp landmark polygon (chặt) + YCbCr threshold (nới); feather mạnh; slider da default = 0 nên lỗi không lộ ngay |
| iOS Safari giới hạn canvas/texture lớn | TB | Cap preview 1600px, export chia tile nếu ảnh > 16MP |
| Model MediaPipe ~5MB làm chậm first load | Thấp | Lazy-load khi thả ảnh đầu tiên + progress bar |
| "Làm trắng da" quá tay trông giả | Thấp | Giới hạn cường độ tối đa của thuật toán (dù slider 100), giữ Cb/Cr trong dải da tự nhiên |

---

## 10. Tiêu chí thành công tổng thể

- Ảnh chân dung qua Auto + tinh chỉnh nhẹ trông **tự nhiên hơn filter mặc định của app phổ thông** (test mù với 5–10 người quen).
- Slider → preview: độ trễ cảm nhận được ≈ 0 (render < 16ms/frame trên laptop trung bình).
- Là portfolio piece thể hiện: computer vision client-side (MediaPipe), GPU programming (WebGL shader), kiến trúc frontend sạch, và tư duy privacy-first.
