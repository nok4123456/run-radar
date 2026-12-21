# Run Radar 跑步雷達

香港及亞洲跑步賽事日曆。前端用繁體中文，免登入。點選組別即可取得可分享嘅固定連結。個人配速同收藏只會保留喺本機瀏覽器。

## 本機驗證

使用 Node.js 22，毋須安裝套件。在專案目錄執行 `node --test test.js`。首次預覽可用以下指令由隨附快照產生網站，然後開啟 `public/index.html`。

```sh
node -e "require('./refresh').build(require('./seed.json'))"
```

本機測試更新時，把上一次成功發布嘅 `history.json` 複製為 `previous.json`，再執行 `node refresh.js`。日常發布由 Actions 處理，唔使每日提交資料。

## 發布及復原

1. GitHub Pages 來源選 GitHub Actions。第一次在 main 執行 Daily race calendar，僅首次勾選 bootstrap。已有部署時禁止再次初始化。
2. 正常更新每日 23:17 UTC（香港次日 07:17）。手動重跑不勾選 bootstrap。系統先讀上次公開快照，再合併可核實嘅來源。如整體核實失敗則保留原站。GitHub 排程可能延後或漏跑，超過 36 小時未更新會在前端提示。
3. 公開 repo 連續 60 日無活動可能停用排程。到 Actions 選取該 workflow，再按 Enable workflow 並手動重跑。參閱 [GitHub 排程規則](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)。
4. 公開快照損毀時可用 restore_run 指定最近一次成功發布嘅 Actions run ID。會以該次快照重新抓取資料，備份保留 30 日，復原前核對日期，期間未收錄嘅變動可能無法還原。

## 資料範圍

- races.json 保存精選組別、路線、官方資料、歷年出處與海外安排。開放及截止日期按當地時間輸入，時分不詳則只填日期。更新新一屆時保留舊 ID，為新一屆建立新 ID，避免覆蓋歷史。
- 香港同時對照 [起跑線日曆](https://www.startline.hk/calendar.ics) 同 [年度賽曆](https://www.startline.hk/2027)。hongkong.js 分開處理來源配對、組別、公告同狀態。hk-extra.json 保留已知組別例外、往屆追蹤同有時間標記嘅備用資料。未有新賽日嘅項目只作參考。
- sources.js 讀取 [Fitz](https://fitz.hk/hksports-timetable/)、[運動筆記](https://running.biji.co/index.php?q=competition) 及 [Run Japan](https://runjapan.jp/) 公開賽曆，另追蹤指定主辦方。日本會按首頁、六個地區及未完結嘅舊賽事編號核對，地區結果分頁時再按縣區細分。每次最多查 80 個詳情頁，超過限制或列表不完整會有提示。澳門及韓國追蹤指定大會。首次收錄日期未必係開放日。
- 報名表可開啟並不保證有位。程式會按頁面格式核對部分日期及名額，其他欄位需人手核實。公開頁面重設、流量限制及登入牆均可能影響更新。調整來源時先確認使用條款及可公開資料範圍。只保存比賽事實、來源連結及原創摘要。
- 關門預算以等速估算。請向大會核對實際路線、中途關門、報名資格及費用。

## 擷取規則及按需維護

每日執行固定程式，不設 AI API、自動改碼或定期 AI 維護。網站「更新紀錄」內嘅 [來源檢查與擷取規則](https://nok4123456.github.io/run-radar/#sources) 供任何人瀏覽。每次新發布沿用上次公開快照嘅 `monitor`，兼容未有呢欄嘅版本 1 資料。

- `monitor.sources` 按固定來源鍵記低檢查方法、項目數、最近成功及異常時間、上次原因同連續異常次數。失敗首次即顯示，連續 3 次優先跟進，成功會清零。上次正常有至少 6 項，今次少一半或以上亦會提示。
- `monitor.runs` 保存近 30 日、最多 90 次成功發布嘅摘要，包括今次新增嘅有日期組別。手動重跑亦算一次。未能發布嘅工作要查 [Actions](https://github.com/nok4123456/run-radar/actions/workflows/pages.yml)。
- 「正常」只指成功讀到指定欄位。個別組別未有截止日期會另列。逾時或暫時性連線錯誤會重試一次。網站拒絕讀取、欄位改動、日期矛盾或分組不明會保留待核查狀態。已知截止時間到咗，頁面仍會按當地時間顯示已截止。
- 需要維護時，先查失敗紀錄同原始公開頁面，對照 `monitor.js` 嘅來源鍵及規則名稱。檢查有冇跳轉、同頁多場活動、不同年份或不同截止用途。以精簡測試資料重現問題，再更新對應讀取函式、規則說明同測試。只抓程式指定嘅公開來源及受支援嘅平台路徑，唔執行網站腳本。
- 用 `node --test test.js` 驗證，然後用上次發布快照跑一次 `node refresh.js`。檢查新舊組別、截止日期、舊連結同記錄，確認後再按專案發布流程更新。公開錯誤訊息只用預設分類，唔好放入原始 HTML、私人表單、網絡回應內容或憑證。

## 查看報名日期

[香港最快截止](https://nok4123456.github.io/run-radar/#hk-deadlines) 會直達按截止日排列嘅清單。日期含年份，有鐘點時會按香港時間顯示。點入組別可睇核對時間及原始報名連結。

- 「報名期內」指大會有明確報名公告、有效報名期或報名平台列出對應組別。實際名額以成功提交為準。「表格可開」只代表見到入口，唔保證有位。
- 日期由賽曆提供時會與報名平台證據分開註明。暫定日期、系列限期、部分開放及沿用舊資料嘅報名狀態會另外標示，唔會當成已確認嘅單站報名期。未公布時間嘅截止日請盡早報名。
- `entry-sources.json` 配對指定屆別、距離同來源。`entry.js` 檢查 WeRun、RaceResults、Sportsoho、Jotform、Joymiles 及指定大會。新賽曆連結只會按支援嘅 HTTPS 網域及路徑直接讀取，不追蹤自動發現網址嘅轉址。未支援嘅格式仍須核實。
- 先睇 `monitor.sources` 嘅方法、時間同錯誤。加入新來源時，先核對屆別、日期、組別及報名用途，再加正常、額滿、失效或多組衝突測試。實際報名頁可能要求登入、排隊或拒絕自動讀取。請勿以單一報名按鈕推斷剩餘名額。

### 本機補查

安裝 Node.js 22 後，在 Windows 專案目錄雙擊 `Check-Entries.cmd`，或喺專案目錄執行 `node local-check.js`。程式會讀取現有公開站嘅歷史，重新核對支援嘅平台，建立 `public/index.html` 預覽同 `local-evidence.json`。補查保存已核實嘅公開日期、報名狀態、來源及核實時間，唔會保存整份網頁、私人表格或登入資料。讀取受阻會沿用較新嘅有效紀錄，未能自動讀取嘅「愛‧女孩」專頁等需另行核對。

補查只會更新本機。按專案流程覆核差異、提交並發布後，GitHub 排程才會讀取補查結果。當次取得嘅有效來源優先。手動發布使用 Daily race calendar，保留 bootstrap 關閉。唔需要 AI API。
