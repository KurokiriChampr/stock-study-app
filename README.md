# stock-study-app

中学生でもわかる株・投資・株取引の学習Webアプリ『ゼロからわかる株の学校』の制作リポジトリです。

制作指示書は docs/brief-20261128.md を参照してください。

## 使い方

- `index.html` をブラウザで開くだけで動きます（ビルド不要・外部通信なし・オフライン可）。
- GitHub Pages では、このリポジトリのルートをそのまま公開できます。
- 進み具合・クイズ成績・シミュレーションの状態は、ブラウザの localStorage にだけ保存されます。

## 構成

- 設計メモ：docs/design-20261128.md（画面構成・データ構造・localStorage のキー設計）
- データ：js/data/（章本文・クイズ・用語集・総合テスト・シミュレーション・ふりがな辞書）
- 報告書：docs/report-20261128-stock-study-app.md

## 検証

```sh
node tools/check-data.js          # データ整合性チェック（Node.js のみで動く）
node tools/smoke-test.js [保存先]  # 表示確認（Playwright と Chromium がある環境のみ）
```

このアプリは学習用です。実際の投資判断はご自身の責任で行ってください。
