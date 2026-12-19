# 歴史資料閲覧・着目箇所選択 v1
2026-12-19
source-reader.html / source-reader.css / source-reader.mjs / source-reader-core.mjs を追加。
公開承認済みかつ studentVisible=true の資料のみ表示。公開資料には正整数 version と非空 segments が必要。segment は id, position, kind（原文/翻刻/要約）, text を持つ。IDは資料ID+ハイフンで始まり資料内で一意。参照形式は {sourceId,sourceVersion,segmentId}。版の履歴保存は未実装。
架空資料 DEMO は明示的な操作検査専用で台帳外。授業記録には保存しない。現在の台帳は公開0件。選択はメモリ内のみ、資料切替・再読み込みで解除。画像領域選択、付箋保存、認証、授業別提示、オフラインは未実装。静的公開データの表示制御はアクセス制御ではない。
登録後のファイル取得、HTMLとJSのID照合、モジュール参照、台帳の公開件数を確認。ブラウザ動作未検査。
次工程：問いのきっかけと説明の根拠を区別する参照モデル、版の保持、サーバー側で授業提示済み資料と参照の整合を検証する設計。既存SQL005～007は未適用。公開版変更なし。
