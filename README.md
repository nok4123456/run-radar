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
- sources.js 讀取 [Fitz](https://fitz.hk/hksports-timetable/)、[運動筆記](https://running.biji.co/index.php?q=competition) 及 [Run Japan](https://runjapan.jp/) 公開賽曆，另追蹤指定主辦方。日本只查首頁部分精選賽事，澳門及韓國追蹤指定大會。首次收錄日期未必係開放日。
- 報名表可開啟並不保證有位。程式會按頁面格式核對部分日期及名額，其他欄位需人手核實。公開頁面重設、流量限制及登入牆均可能影響更新。調整來源時先確認使用條款及可公開資料範圍。只保存比賽事實、來源連結及原創摘要。
- 關門預算以等速估算。請向大會核對實際路線、中途關門、報名資格及費用。
