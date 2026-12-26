# 拍拍算熱量｜AI 台灣飲食熱量與健康管理 (Calories Scanner)

專為台灣外食族打造的單頁式 AI 飲食熱量追蹤與健康管理網頁應用，免安裝、免後端伺服器，直接開啟即可使用。

🔗 **線上體驗（GitHub Pages）**：https://woodochild.github.io/calories-scanner/

---

## 主要功能

- **🍱 拍照 AI 食物辨識 + 外拉式雜誌風標註**：支援台灣便當、小吃、自助餐、麵食與手搖飲，自動標記食物位置、熱量與三大營養素，點擊倍率即可即時微調份量。
- **🏷️ 營養標示直讀 (OCR)**：直接拍攝包裝背面的營養標示表，精準解析每一份量與整份熱量。
- **🧮 TDEE / BMR 智慧目標計算**：依生理性別、年齡、身高、體重與活動量自動試算每日熱量與蛋白質／碳水／脂肪目標。
- **✨ 剩餘熱量 AI 下一餐推薦**：根據今日剩餘熱量與蛋白質缺口，針對 7-11／全家超商、台灣自助餐／小吃、健康餐盒推薦實際買得到的搭配組合。
- **💧 飲水與體重紀錄**：一鍵記錄每日飲水量與體重變化。
- **📈 7 天 / 30 天趨勢報表**：自動統計連續達標天數、平均熱量、平均飲水與體重變化曲線。
- **⭐ 常用餐點一鍵加入**：收藏常吃的早餐、拿鐵、超商雞胸肉，一鍵快速入帳。
- **📊 Google Sheet 雲端同步（選用）**：內建 Google Apps Script v2.1 腳本，可將飲食紀錄、飲水、體重與常用餐點同步至個人 Google 試算表。

---

## 快速開始

### 1. 立即體驗（Demo Mode）
直接開啟 [線上網頁](https://woodochild.github.io/calories-scanner/) 或在瀏覽器開啟 `index.html`，預設為「離線體驗模式」，不需 API Key 即可試用拍照辨識、OCR 與 AI 推薦流程。

### 2. 啟用真實 Gemini AI 辨識
1. 前往 [Google AI Studio](https://aistudio.google.com/apikey) 取得免費 Gemini API Key。
2. 點擊網頁右上角 **🔑 體驗模式**，貼上 API Key 並選擇模型（預設 `gemini-3.5-flash-lite`），儲存即可啟用真實 AI 分析。
3. API Key 僅儲存在你本機瀏覽器的 `localStorage`，並透過 `x-goog-api-key` HTTP Header 直接傳送至 Google Gemini API。

### 3. 串接 Google Sheet 雲端存檔（選用）
1. 建立一份新的 Google 試算表，點擊上方選單 **「擴充功能 → Apps Script」**。
2. 點擊網頁右上角 **👤 登入**，展開 **「3 步驟串接我的 Google Sheet」**，點擊 **「一鍵複製 Google Apps Script v2.1 後端程式碼」** 並貼入 Apps Script 存檔。
3. 點擊右上角 **「部署 → 新增部署作業 → 網頁應用程式」**，執行身分選 **「我」**、存取權選 **「所有人」**，將部署後的 `/exec` 網址貼回網頁儲存即可。

> **安全說明**：Apps Script v2.1 所有資料讀寫與刪除操作均會驗證帳號與 SHA-256 密碼雜湊，並具備試算表公式注入防護。

---

## 專案結構

```text
calories-scanner/
├── index.html   # 完整單頁應用程式（Tailwind CSS + Vanilla JS + SVG 圖表）
└── README.md    # 專案說明文件
```
