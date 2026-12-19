# 学級共有の設計（未接続）

Supabase Authで教師は認証済みアカウント、児童は匿名認証。授業ルームへの参加は期限付き招待コードをサーバー側で検証する。rooms、members、polls、votes、questionsを分離し、RLSで所属ルームと教師権限を検証する。投票はpoll_idとuser_idの一意制約で重複を防ぐ。集計は教師のみ閲覧可能とし、教師の公開操作後に児童へ集計値を返す。児童同士の個別回答は公開しない。Realtimeで教師画面を更新する。秘密鍵はGitHub Pagesに置かない。授業終了時に閉鎖・削除できるようにする。学校の承認、匿名認証の乱用対策、権限テスト、2端末実機検査が必要。

公式資料：https://supabase.com/docs/guides/database/postgres/row-level-security
https://supabase.com/docs/guides/realtime/postgres-changes

現状：プロジェクト未接続。実データ送信なし。