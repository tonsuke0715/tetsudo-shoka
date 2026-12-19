# T001-INTEGRATION-01
2026-12-19。教師用課題プリセットを classroom.html / classroom.js に実装。教師・roomの存在を確認、既入力置換は確認、入力のみで送信なし。既存 start_initial_thinking を利用。改訂08-R1本体、地図処理、DB、公開mainは未変更。
静的再取得検査: {"presetUnique":true,"noticeUnique":true,"buttonType":true,"handler":true,"originalSubmit":true,"noDuplicateIds":true}。JS実行・ブラウザ・DB検査は今回未実施。
## 接続契約
初期思考 hypothesis/reason/uncertainty → save_initial_thought。討論開始 begin_inquiry_discussion。疑問・気づき submit_question_with_refs、教師公開後コメント submit_discussion_comment。追加資料 present_source_segment。振り返り save_reflection、維持・修正・保留。資料参照は sourceId/sourceVersion/segmentId の組でサーバー提示済み資料のみ。ローカルHTMLのL1等は正式資料IDではない。JSON自動取り込み、匿名ID連携、iframe、postMessageは未実装。暫定的に別タブの手動転記。初期思考中の他者記録非表示を維持。個人記録の投影禁止。
## 次の実装
地図教材の配布経路確定、正式資料台帳への登録（原典・権利確認後）、学級内リンクと課題種別の永続化、架空資料による試験。現状の授業作成時には神戸までの所要日数の予想問題が固定生成されるため、T001専用授業モードを別途設計する。005–015のSQL未適用、成人テストのみ。公開阻止条件は既存統合検査計画を継承。
