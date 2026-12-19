# 歴史資料管理仕様 v1
資料台帳 data/sources.json は公開リポジトリ内の静的データ。秘密情報・児童記録・未許諾画像を置かない。studentVisible は表示制御でありアクセス制御ではない。教師専用の非公開情報は将来認証付きDBで管理する。
## データ契約
schemaVersion は形式、revision は台帳更新番号。sources の id は S+3桁の固定識別子、再利用しない。date は ISO 日付または年、未確定は null。provider は所蔵または公開機関。status は draft/reviewed/published/retired。初期7件はすべて draft。公開には原典・利用条件・教材審査を要する。studentVisible は published の場合のみ true を許す。
segments は将来の着目箇所配列。各要素に固定ID、資料版、位置（頁・段落等）、種別（原文/翻刻/要約）、本文を持たせる。初期は空。引用箇所変更時は版を更新し、既存学習記録の参照先を保持する。
## 検査
初期登録7件、ID重複なし、全件draftかつstudentVisible=false、HTTPSリンク、JSON解析を確認。リンク先原典の再確認・権利確認は未実施。画面・DB・公開制御の実装と実機検査は未実施。
## 次工程
読み取り専用の開発用資料台帳画面、検索・分類・詳細表示。次いで公開済み資料のみの児童画面。授業ごとの提示制御は認証付きRPCで実装予定。既存SQL005～007は未適用のまま。公開版を変更しない。
