# 智慧旅程安排系統（Smart Day-Trip Planner）

一套專為台灣一日遊設計的互動式智慧排程網頁應用，支援全台 22 縣市空間圈選、地圖直接釘選起終點（A 進 B 出）、免費 OSRM 真實路網估算、回程車程預留、多交通工具切換與 Google Maps / 日曆 / 試算表一鍵匯出。

- **線上體驗（GitHub Pages）**：https://happyfarmer-dot.github.io/smart-day-trip-planner/
- **GitHub Repository**：https://github.com/happyfarmer-dot/smart-day-trip-planner

---

## 核心功能

- **空間圈選與 A 進 B 出起終點**：支援全台 22 縣市快速切換、錨點＋雙層距離（第一踩點最遠距離 5–120 km / 景點間單趟上限 3–30 km）、多邊形自由圈選，以及在地圖上直接釘選／拖曳出發點與不同終點。
- **雙池隔離與智慧排程**：自動分離景點池與餐飲池，於午／晚餐時段安插美食、避開公休日與營業時間外站點，並透過考量起終點的 2-opt 順路最佳化減少折返。
- **免費 OSRM 真實路網與降級機制**：開車／騎車／步行自動串接免費 OSRM 路網 API 取得真實車程與沿路折線；若 API 暫時無法連線則自動降級為 1.3 倍直線估算並顯示狀態徽章（大眾運輸維持單一均速）。
- **回程車程預留與單站微調**：以「回到出發點的時間」為基準預留回程車程並顯示預計返抵時間；支援單站鎖定、換一個、移除、上下調序、增減停留 15 分鐘與雨天室內備案切換。
- **完整匯出與不掉站分享**：支援 Google Maps 多點導航（含 `travelmode` 與起終點）、Google 日曆、`.ics` 行事曆、Google 試算表 UTF-8 `.csv`、Google 文件與內含景點快照的分享連結／本機方案儲存。

---

## 技術棧

- **前端框架**：React 19 + TypeScript + Vite 8
- **樣式設計**：Tailwind CSS v4（護眼深炭灰主題）
- **地圖與空間運算**：Leaflet + React-Leaflet + Leaflet-Draw + Turf.js
- **外部資料源**：OpenStreetMap Overpass API、OSRM 路網 API、Google Maps Places API (New)（選填）
- **測試與品質**：Vitest + Oxlint

---

## 本機開發與測試指令

```bash
# 安裝相依套件
npm ci

# 啟動本機開發伺服器
npm run dev

# 執行全部單元測試
npx vitest run

# 執行靜態檢查
npm run lint

# 建置正式版（含 TypeScript 型別檢查）
npm run build
```

---

## Google Maps API 設定說明（選填）

未設定 API 金鑰時，系統會自動使用**內建台灣精選景點庫＋OpenStreetMap 即時資料＋免費 OSRM 路網**，無須任何設定即可使用。

若希望取得 Google 最新星等、評論數與營業時間，可依以下方式啟用：

1. 前往 [Google Cloud Console](https://console.cloud.google.com/) 建立專案並啟用帳單帳戶（含每月免費額度）。
2. 在「API 和服務 → 程式庫」啟用 **Maps JavaScript API** 與 **Places API (New)**。
3. 在「憑證」建立 `AIza...` 開頭的 API 金鑰，並建議設定**網站來源限制**（如 `https://happyfarmer-dot.github.io/*`）與 **API 限制**。
4. 於網頁右上角點擊「連接 Google Maps API」貼上金鑰（僅存於瀏覽器 `localStorage`），或在 GitHub Repository 的 `Settings → Secrets and variables → Actions` 新增 `VITE_GOOGLE_MAPS_API_KEY` 供建置期自動注入。
