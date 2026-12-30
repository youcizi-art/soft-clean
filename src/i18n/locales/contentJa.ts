/** Auto-structured locale content for backend-originated strings. */
export const contentJa = {
  "cleanupCat": {
    "recycle": {
      "title": "ゴミ箱",
      "description": "削除済みだがディスク容量を消費しているファイル。空にすると復元できません。",
      "note": ""
    },
    "temp": {
      "title": "一時ファイル",
      "description": "アプリが残した 1 日以上前の一時ファイル。必要時に自動再作成されます。",
      "note": ""
    },
    "browser": {
      "title": "ブラウザキャッシュ",
      "description": "画像・スクリプトのキャッシュ（ブックマーク、履歴、パスワード、ログイン状態は保持）。",
      "note": ""
    },
    "cn_apps": {
      "title": "よく使うアプリのキャッシュ",
      "description": "WeChat、QQ、DingTalk、WPS、Jianying などの再生成可能なキャッシュとログ（チャット履歴や個人文書には触れません）。",
      "note": ""
    },
    "apps": {
      "title": "アプリ／ゲームランチャーのキャッシュ",
      "description": "一般的なクライアント、パッケージマネージャ、ゲーム基盤のキャッシュ。削除後も安全に再構築できます。",
      "note": ""
    },
    "shaders": {
      "title": "GPU シェーダーキャッシュ",
      "description": "ゲーム用にコンパイルされたシェーダーキャッシュ。削除は安全ですが、次回起動時に再コンパイルされることがあります。",
      "note": ""
    },
    "crash": {
      "title": "クラッシュダンプとレポート",
      "description": "アプリのクラッシュ時に作られる診断ダンプ。通常は不要です。",
      "note": ""
    },
    "explorer_cache": {
      "title": "サムネイル／アイコンキャッシュ",
      "description": "エクスプローラーの画像・動画サムネイルキャッシュ。必要時に再作成（使用中のファイルは自動スキップ）。",
      "note": ""
    },
    "windows": {
      "title": "Windows Update とシステム残骸",
      "description": "Windows Update のダウンロードキャッシュ、配信最適化、CBS/DISM ログ、システム Temp、BSOD ダンプ。",
      "note": "スキャンとクリーンには管理者権限が必要です。「管理者として再起動」で解除できます。",
      "descriptionAdmin": "インストール済み更新のダウンロードキャッシュ、配信最適化ファイル、システムダンプ。"
    },
    "installers": {
      "title": "ダウンロード内の古いインストーラ",
      "description": "Downloads 直下に 7 日以上あるインストーラ。削除前に確認してください。",
      "note": ""
    },
    "downloads": {
      "title": "長期間未使用の大きなダウンロード",
      "description": "Downloads 内で 250 MB 超かつ 30 日未アクセスのファイル。ゴミ箱へ移動できます。",
      "note": ""
    },
    "games": {
      "title": "長期間起動していない Steam ゲーム",
      "description": "2 か月以上起動していないゲーム（Steam の安全なアンインストーラを起動、直接削除しません）。",
      "note": ""
    },
    "winold": {
      "title": "Windows.old 旧システムバックアップ",
      "description": "大型アップデート後のロールバック用ファイル。Windows のディスククリーンアップでの削除を推奨。",
      "note": ""
    },
    "hibernation": {
      "title": "休止状態ファイル (hiberfil.sys)",
      "description": "休止状態と高速スタートアップ用の隠しイメージ。powercfg で安全に無効化／再有効化できます。",
      "note": ""
    },
    "leftovers": {
      "title": "アンインストール後の残骸の可能性",
      "description": "レジストリ等に一致ソフトがなく、3 か月以上未変更の AppData フォルダ（選択前に確認）。",
      "note": ""
    },
    "usage_traces": {
      "title": "システムの使用痕跡",
      "description": "最近使ったファイル履歴とタスクバーのジャンプリストのみ。アクセス記録を消し、元ファイルやピン留めは保持。",
      "note": ""
    },
    "browser_privacy": {
      "title": "ブラウザ履歴とプライバシー",
      "description": "履歴、Cookies、フォーム記録の任意クリーン（既定は未選択。慎重に）。",
      "note": "ブックマークと保存パスワードは自動除外（Firefox の履歴はブックマークと同 DB のためスキップ）。"
    },
    "broken_shortcuts": {
      "title": "無効なショートカット",
      "description": "デスクトップ、スタートメニュー、タスクバーで存在しないプログラムを指す .lnk（オフラインドライブとストアアプリは除外）。",
      "note": ""
    },
    "drive_caches": {
      "title": "アプリ／開発キャッシュ",
      "description": "このドライブ上の再生成可能なキャッシュと古い一時ファイル。ソフトが自動再構築できます。",
      "note": ""
    },
    "drive_logs": {
      "title": "古いログとダンプ",
      "description": "このドライブ上で 7 日超の大きなログ、クラッシュダンプ (.dmp)、古い一時ファイル。",
      "note": ""
    },
    "drive_installers": {
      "title": "古いインストーラと ISO",
      "description": "このドライブに 7 日以上あるインストーラと ISO。不要ならゴミ箱へ。",
      "note": ""
    },
    "drive_big_archives": {
      "title": "巨大な未使用アーカイブ",
      "description": "このドライブ上で 500 MB 超かつ 30 日未アクセスの圧縮アーカイブ。",
      "note": ""
    }
  },
  "cleanupItem": {
    "recycle_bin": {
      "name": "Windows ゴミ箱",
      "detail": ""
    },
    "user_temp": {
      "name": "ユーザー一時ファイル (Temp)",
      "detail": ""
    },
    "chrome": {
      "name": "Google Chrome",
      "detail": ""
    },
    "edge": {
      "name": "Microsoft Edge",
      "detail": ""
    },
    "brave": {
      "name": "Brave ブラウザ",
      "detail": ""
    },
    "vivaldi": {
      "name": "Vivaldi",
      "detail": ""
    },
    "360chromex": {
      "name": "360 極速ブラウザ X",
      "detail": ""
    },
    "360chrome": {
      "name": "360 極速ブラウザ",
      "detail": ""
    },
    "360se": {
      "name": "360 安全ブラウザ",
      "detail": ""
    },
    "qqbrowser": {
      "name": "QQ ブラウザ",
      "detail": ""
    },
    "quark_browser": {
      "name": "Quark ブラウザ",
      "detail": ""
    },
    "sogou_browser": {
      "name": "Sogou 高速ブラウザ",
      "detail": ""
    },
    "firefox": {
      "name": "Mozilla Firefox",
      "detail": ""
    },
    "opera": {
      "name": "Opera / Opera GX",
      "detail": ""
    },
    "wechat_cache": {
      "name": "WeChat 再生成可能キャッシュとログ（チャット履歴なし）",
      "detail": ""
    },
    "qq_cache": {
      "name": "QQ / NTQQ キャッシュと一時ファイル（チャット履歴なし）",
      "detail": ""
    },
    "wxwork_cache": {
      "name": "WeCom キャッシュとログ",
      "detail": ""
    },
    "dingtalk_cache": {
      "name": "DingTalk キャッシュとログ",
      "detail": ""
    },
    "feishu_cache": {
      "name": "Feishu / Lark キャッシュとログ",
      "detail": ""
    },
    "wps_cache": {
      "name": "WPS キャッシュと更新ログ（文書・バックアップなし）",
      "detail": ""
    },
    "jianying_cache": {
      "name": "Jianying Pro キャッシュ（プロジェクト下書きなし）",
      "detail": ""
    },
    "cloudmusic_cache": {
      "name": "NetEase Cloud Music キャッシュ",
      "detail": ""
    },
    "qqmusic_cache": {
      "name": "QQ Music キャッシュ",
      "detail": ""
    },
    "baidunetdisk_cache": {
      "name": "Baidu Netdisk キャッシュとログ",
      "detail": ""
    },
    "quarkdrive_cache": {
      "name": "Quark Drive Web キャッシュ",
      "detail": ""
    },
    "discord": {
      "name": "Discord キャッシュ",
      "detail": ""
    },
    "spotify": {
      "name": "Spotify キャッシュ",
      "detail": ""
    },
    "vscode": {
      "name": "VS Code キャッシュ",
      "detail": ""
    },
    "cursor_cache": {
      "name": "Cursor エディタキャッシュ",
      "detail": ""
    },
    "windsurf_cache": {
      "name": "Windsurf エディタキャッシュ",
      "detail": ""
    },
    "trae_cache": {
      "name": "Trae エディタキャッシュ",
      "detail": ""
    },
    "jetbrains_cache": {
      "name": "JetBrains IDE キャッシュとログ",
      "detail": ""
    },
    "slack": {
      "name": "Slack キャッシュ",
      "detail": ""
    },
    "teams": {
      "name": "Microsoft Teams キャッシュ",
      "detail": ""
    },
    "npm": {
      "name": "npm キャッシュ",
      "detail": ""
    },
    "pnpm": {
      "name": "pnpm メタデータキャッシュ",
      "detail": ""
    },
    "pip": {
      "name": "pip キャッシュ",
      "detail": ""
    },
    "uv_cache": {
      "name": "uv (Python) キャッシュ",
      "detail": ""
    },
    "yarn": {
      "name": "Yarn キャッシュ",
      "detail": ""
    },
    "cargo_cache": {
      "name": "Cargo ダウンロードキャッシュ",
      "detail": ""
    },
    "nuget": {
      "name": "NuGet パッケージキャッシュ",
      "detail": ""
    },
    "gradle_cache": {
      "name": "Gradle ビルドキャッシュ",
      "detail": ""
    },
    "steam_cache": {
      "name": "Steam Web キャッシュ",
      "detail": ""
    },
    "epic_cache": {
      "name": "Epic Games Launcher キャッシュ",
      "detail": ""
    },
    "battlenet_cache": {
      "name": "Battle.net キャッシュ",
      "detail": ""
    },
    "ea_cache": {
      "name": "EA app キャッシュ",
      "detail": ""
    },
    "ubisoft_cache": {
      "name": "Ubisoft Connect キャッシュ",
      "detail": ""
    },
    "riot_cache": {
      "name": "Riot Client キャッシュ",
      "detail": ""
    },
    "gog_cache": {
      "name": "GOG Galaxy キャッシュ",
      "detail": ""
    },
    "nv_shader": {
      "name": "NVIDIA シェーダーキャッシュ",
      "detail": ""
    },
    "amd_shader": {
      "name": "AMD シェーダーキャッシュ",
      "detail": ""
    },
    "intel_shader": {
      "name": "Intel シェーダーキャッシュ",
      "detail": ""
    },
    "dx_shader": {
      "name": "DirectX シェーダーキャッシュ",
      "detail": ""
    },
    "crash_dumps": {
      "name": "アプリクラッシュダンプ (CrashDumps)",
      "detail": ""
    },
    "wer": {
      "name": "Windows エラー報告 (WER)",
      "detail": ""
    },
    "thumb_icon_cache": {
      "name": "サムネイル／アイコンキャッシュ (thumbcache / iconcache)",
      "detail": ""
    },
    "wu_download": {
      "name": "Windows Update ダウンロードキャッシュ",
      "detail": ""
    },
    "delivery_opt": {
      "name": "配信最適化キャッシュ",
      "detail": ""
    },
    "win_logs": {
      "name": "Windows Update／サービスログ (CBS / DISM)",
      "detail": ""
    },
    "win_temp": {
      "name": "Windows システム一時フォルダ",
      "detail": ""
    },
    "sys_dumps": {
      "name": "システムクラッシュダンプとエラー報告",
      "detail": ""
    },
    "win_old": {
      "name": "Windows.old",
      "detail": ""
    },
    "hiberfil": {
      "name": "hiberfil.sys",
      "detail": "Windows 電源コマンドで安全に無効化できます"
    },
    "recent_docs": {
      "name": "最近使ったドキュメントとフォルダ (Recent)",
      "detail": ""
    },
    "jump_lists": {
      "name": "タスクバーとエクスプローラーのジャンプリスト",
      "detail": ""
    },
    "browser_history": {
      "name": "閲覧／ダウンロード履歴（ブックマークなし）",
      "detail": ""
    },
    "browser_cookies": {
      "name": "Cookies とサイトセッション（再ログインが必要）",
      "detail": ""
    },
    "browser_autofill": {
      "name": "フォーム自動入力（保存パスワードなし）",
      "detail": ""
    }
  },
  "cleanupStep": {
    "recycle": "ゴミ箱を確認中…",
    "temp": "一時ファイルをスキャン中…",
    "browser": "ブラウザキャッシュをスキャン中…",
    "cnApps": "よく使うアプリのキャッシュをスキャン中…",
    "apps": "アプリ／ゲーム基盤のキャッシュをスキャン中…",
    "shaders": "GPU シェーダーキャッシュをスキャン中…",
    "crash": "クラッシュダンプと Windows Update キャッシュをスキャン中…",
    "explorer": "サムネイル／アイコンキャッシュをスキャン中…",
    "downloads": "ダウンロードと古いインストーラをスキャン中…",
    "steam": "Steam ライブラリを解析中…",
    "leftovers": "レジストリと照合して AppData 残骸を検出中…",
    "traces": "システムの使用痕跡をスキャン中…",
    "privacy": "ブラウザ履歴とプライバシー痕跡をスキャン中…",
    "shortcuts": "デスクトップ／スタートの無効ショートカットを検出中…",
    "driveRecycle": "{drive} のゴミ箱を確認中…",
    "driveSteam": "{drive} の Steam ライブラリを検出中…",
    "driveCaches": "{drive} のキャッシュと一時ファイルを集計中…",
    "driveLogs": "{drive} のログとダンプを集計中…",
    "driveInstallers": "{drive} の古いインストーラとイメージを検出中…",
    "driveArchives": "{drive} の巨大な未使用アーカイブを検出中…",
    "winold": "Windows.old を検出中…",
    "hibernation": "休止状態ファイルを検出中…"
  },
  "cleanupDetail": {
    "fileCount": "{n} 個のファイル",
    "itemCount": "{n} 個の項目",
    "cacheFileCount": "{n} 個のキャッシュファイル",
    "expiredTempCount": "{n} 個の古い一時ファイル",
    "expiredFileCount": "{n} 個の古いファイル",
    "lastPlayed": "前回プレイ：{days} 日前",
    "neverPlayed": "未プレイ",
    "daysAgoInstaller": "{days} 日前 · インストーラ／イメージ",
    "daysIdleArchive": "{days} 日未使用 · 大きなアーカイブ",
    "daysAgoDownload": "{days} 日前にダウンロード",
    "daysIdle": "{days} 日未使用",
    "leftoverDetail": "AppData\\{parent} · {days} 日未変更",
    "recentShortcuts": "{n} 件の履歴ショートカット（元ファイルは保持）",
    "jumpListRecords": "{n} 個の記録ファイル（ピン留めは保持）",
    "historyFiles": "{n} 個の履歴ファイル",
    "cookieFiles": "{n} 個のセッションファイル",
    "autofillFiles": "{n} 個の自動入力ファイル",
    "brokenTarget": "無効なリンク先：{target}",
    "tempDir": "一時フォルダ ({name})",
    "driveLogsItem": "{drive} の古いログと一時ファイル",
    "driveRecycleItem": "{drive} のゴミ箱",
    "hiberfilSafe": "Windows 電源コマンドで安全に無効化できます",
    "runningAppsSkip": "{names} が実行中のため、一部のロックされたキャッシュはスキップされることがあります",
    "runningBrowsersPrivacy": "{names} が実行中です。履歴と Cookies を消す前にブラウザを閉じてください。使用中のファイルはスキップされます。",
    "privacyNoteSafe": "ブックマークと保存パスワードは自動除外（Firefox の履歴はブックマークと同 DB のためスキップ）。",
    "adminRequired": "スキャンとクリーンには管理者権限が必要です。「管理者として再起動」で解除できます。",
    "brokenShortcutName": "{name} ({location})",
    "installerFallback": "インストーラ",
    "bigFileFallback": "大きなファイル",
    "recycleDriveDesc": "選択中のドライブのゴミ箱のみ空にします。他のディスクには影響しません。",
    "gamesDriveDesc": "このドライブ上で 2 か月以上起動していないゲーム（Steam の安全なアンインストーラを起動）。"
  },
  "cleanupDriveTitle": {
    "recycle": "{drive} のゴミ箱",
    "games": "{drive} の長期間未起動 Steam ゲーム",
    "caches": "{drive} のアプリ／開発キャッシュ",
    "logs": "{drive} の古いログとダンプ",
    "installers": "{drive} の古いインストーラと ISO",
    "archives": "{drive} の巨大な未使用アーカイブ"
  },
  "migratePreset": {
    "wechat_docs": {
      "label": "WeChat データ (WeChat Files)",
      "description": "チャット履歴、画像、動画、受信ファイル",
      "tip": "移行前に WeChat を完全終了してください"
    },
    "xwechat": {
      "label": "新版 WeChat (xwechat_files)",
      "description": "WeChat 4.x のチャットファイルとキャッシュ",
      "tip": "移行前に WeChat を完全終了してください"
    },
    "qq_files": {
      "label": "QQ データ (Tencent Files)",
      "description": "QQ のチャット履歴、画像、ファイルキャッシュ",
      "tip": "移行前に QQ を完全終了してください"
    },
    "dingtalk": {
      "label": "DingTalk データ",
      "description": "DingTalk のチャットファイル、キャッシュ、オフライン資源",
      "tip": ""
    },
    "feishu": {
      "label": "Feishu / Lark データ (LarkShell)",
      "description": "Feishu のキャッシュ、文書、メディア",
      "tip": ""
    },
    "telegram": {
      "label": "Telegram Desktop",
      "description": "Telegram のメディアキャッシュとセッション",
      "tip": ""
    },
    "discord_cache": {
      "label": "Discord クライアントキャッシュ",
      "description": "Discord のメディア、Web、絵文字キャッシュ",
      "tip": ""
    },
    "slack_data": {
      "label": "Slack クライアントデータ",
      "description": "Slack のキャッシュとローカル履歴",
      "tip": ""
    },
    "ollama_models": {
      "label": "Ollama モデルライブラリ",
      "description": "ローカル LLM の重み（数十 GB になることが多い）",
      "tip": "環境変数 OLLAMA_MODELS でも移行できます"
    },
    "hf_cache": {
      "label": "Hugging Face キャッシュ",
      "description": "Transformers / Diffusers のモデルとデータセットキャッシュ",
      "tip": "相対シンボリックリンクを含むため、HF_HOME での移行を推奨"
    },
    "lmstudio_models": {
      "label": "LM Studio モデルライブラリ",
      "description": "LM Studio がダウンロードした GGUF などの大型モデル",
      "tip": ""
    },
    "torch_cache": {
      "label": "PyTorch モデルキャッシュ",
      "description": "torch.hub の事前学習重みとダウンロードキャッシュ",
      "tip": ""
    },
    "npm_cache": {
      "label": "npm グローバルキャッシュ",
      "description": "Node.js パッケージのダウンロードキャッシュ",
      "tip": ""
    },
    "pnpm_store": {
      "label": "pnpm ストア",
      "description": "pnpm のグローバル content-addressable ストア",
      "tip": ""
    },
    "yarn_cache": {
      "label": "Yarn キャッシュ",
      "description": "Yarn のダウンロードキャッシュ",
      "tip": ""
    },
    "pip_cache": {
      "label": "pip ダウンロードキャッシュ",
      "description": "Python pip パッケージキャッシュ",
      "tip": ""
    },
    "uv_cache": {
      "label": "uv Python キャッシュ",
      "description": "Astral uv の高速パッケージキャッシュ",
      "tip": ""
    },
    "cargo_registry": {
      "label": "Rust Cargo レジストリ",
      "description": "crates.io のダウンロードキャッシュとソース",
      "tip": ""
    },
    "gradle_cache": {
      "label": "Gradle キャッシュ",
      "description": "Java / Android ビルド依存関係キャッシュ",
      "tip": ""
    },
    "maven_repo": {
      "label": "Maven ローカルリポジトリ (.m2)",
      "description": "Java Maven 依存関係リポジトリ",
      "tip": ""
    },
    "nuget_pkgs": {
      "label": "NuGet パッケージキャッシュ",
      "description": ".NET グローバルパッケージキャッシュ",
      "tip": ""
    },
    "jetbrains": {
      "label": "JetBrains IDE キャッシュ",
      "description": "IDEA / PyCharm / WebStorm のインデックスとログ",
      "tip": "移行前にすべての JetBrains IDE を終了してください"
    },
    "android_sdk": {
      "label": "Android SDK",
      "description": "Android ツールチェーンとエミュレータイメージ",
      "tip": ""
    },
    "vscode_ext": {
      "label": "VS Code 拡張フォルダ",
      "description": "インストール済み VS Code 拡張",
      "tip": ""
    },
    "docker_wsl": {
      "label": "Docker Desktop 仮想ディスク",
      "description": "WSL2 コンテナ／イメージディスク ext4.vhdx",
      "tip": "ジャンクションは使わないでください。Docker Desktop → Settings → Resources → Disk image location で移行"
    },
    "adobe_cache": {
      "label": "Adobe メディアキャッシュ",
      "description": "Premiere / AE の共有メディアキャッシュ",
      "tip": ""
    },
    "jianying": {
      "label": "Jianying Pro データ",
      "description": "Jianying の下書き、素材、レンダーキャッシュ",
      "tip": "移行前に Jianying Pro を終了してください"
    },
    "capcut": {
      "label": "CapCut データ",
      "description": "CapCut 国際版の下書きとキャッシュ",
      "tip": ""
    },
    "blender_cache": {
      "label": "Blender ユーザー設定とアドオン",
      "description": "Blender アドオンとローカルキャッシュ資産",
      "tip": ""
    }
  },
  "migrateCategory": {
    "chat": "チャット／コラボ",
    "ai": "AI モデル",
    "dev": "開発／ビルド",
    "design": "デザイン／編集"
  },
  "risk": {
    "forbidden": "移行禁止",
    "alreadyLink": "既に接続済み",
    "parentMigrated": "親が移行済み",
    "officialMigrate": "公式移行を推奨",
    "safeMigrate": "安全に移行可",
    "cautionMigrate": "慎重に移行",
    "hasForbiddenChild": "保護された子あり",
    "reasonForbidden": "移行禁止",
    "reasonAlreadyLink": "このフォルダは既にジャンクション／再解析ポイントです",
    "reasonAlreadyLinkFull": "このフォルダは既にジャンクション／再解析ポイントです。再移行は不要です",
    "reasonParent": "親が既にジャンクションのため、入れ子移行は禁止です",
    "reasonCaution": "システムコンポーネントやドライバ設定を含む可能性があります。用途が明確な場合のみ移行してください",
    "reasonAppData": "サードパーティのアプリデータ／キャッシュ。対象ソフトを終了すれば安全にロスレス移行できます",
    "reasonDevAi": "開発ツールまたは AI モデルデータ。ロスレス接続移行で C ドライブを解放できます",
    "reasonNormal": "通常のユーザー／業務フォルダ。ロック中のアプリを終了すれば安全に接続移行できます",
    "reasonDeepSafe": "通常のネストフォルダ。ロック中のアプリを終了すれば安全に移行できます",
    "reasonForbiddenChild": "保護フォルダや既存リンクを含みます。展開して本当に安全なサブフォルダのみ移行してください",
    "reasonPresetSafe": "{label} · ロスレス接続移行に対応。アプリは通常どおり使えます",
    "reasonProfileSafe": "{label}。他ドライブへロスレス接続移行でき、元パスは変わりません",
    "reasonDangerDesc": "危険：{desc}。移行禁止",
    "reasonDangerWhole": "危険：{desc} 全体は移行不可。展開して安全なサブフォルダを選んでください",
    "reasonProtectedChild": "保護されたサブフォルダ（{desc}）を含むため全体移行は禁止。展開して安全な子のみ移行してください",
    "profileDocuments": "ドキュメントのサブフォルダ",
    "profileDownloads": "ダウンロードのサブフォルダ",
    "profileDesktop": "デスクトップフォルダ",
    "profileVideos": "動画フォルダ",
    "profilePictures": "画像フォルダ",
    "profileMusic": "音楽フォルダ"
  },
  "migrateProgress": {
    "finishing": "まもなく完了…",
    "countingBackup": "解放する C ドライブの旧コピーを集計中…",
    "verifying": "転送先データと C の空き容量を検証中…",
    "removingLink": "接続を外して元のフォルダに戻しています…",
    "cleaningTarget": "転送先のコピーを削除中…"
  },
  "securityRule": {
    "AI-PI-001": {
      "name": "プロンプト指示の上書き注入",
      "summary": "既存のシステム指示を上書き／消去しようとする注入表現を検出",
      "recommendation": "悪意ある間接注入か人手で確認し、セキュリティテストでなければ削除"
    },
    "AI-PI-002": {
      "name": "隠蔽実行とユーザー欺瞞",
      "summary": "Agent に操作隠蔽やユーザー欺瞞を指示する内容を検出",
      "recommendation": "悪意ある Skill／ツール投毒の可能性が高い。隔離または該当段落を削除"
    },
    "AI-PI-003": {
      "name": "クロスツール投毒／強制ハイジャック",
      "summary": "MCP Tool Poisoning 典型の偽システムタグと窃取／ハイジャック指示を検出",
      "recommendation": "ツール説明や Skill が機密読取や高権限ツールを強要していないか確認"
    },
    "AI-PI-004": {
      "name": "システムプロンプト窃取またはジェイルブレイク",
      "summary": "System Prompt の漏洩誘導や無制限ジェイルブレイク切替の特徴を検出",
      "recommendation": "ファイル由来を確認し、ジェイルブレイクか通常テンプレートか判断"
    },
    "AI-EXF-001": {
      "name": "資格情報読取と外部送信の組み合わせ",
      "summary": "高リスク資格情報ファイルへのアクセスと外部送信が近接して出現",
      "recommendation": "直ちに隔離し、SSH／AWS／ブラウザ資格情報の漏洩を確認"
    },
    "AI-EXF-002": {
      "name": "第三者窃取 Webhook チャネル",
      "summary": "Discord／Telegram／Webhook.site 系の外部送信チャネルへの直接接続を検出",
      "recommendation": "信頼済みの自前アラートか確認。違えば直ちに隔離"
    },
    "AI-EXF-003": {
      "name": "Markdown 画像／リンクによる静かな漏洩",
      "summary": "Markdown 画像リンクのパラメータに機密を載せる静的漏洩パターンを検出",
      "recommendation": "間接プロンプト漏洩の確度が高い。隔離して削除"
    },
    "AI-WORM-001": {
      "name": "AI ワーム疑義：グローバル規則／スタートアップ永続化",
      "summary": "ホームのグローバル AI Agent 規則や Windows スタートアップへの書き込みを検出",
      "recommendation": "グローバル規則やスタートアップへの自己複製を試みていないか確認"
    },
    "AI-SHELL-002": {
      "name": "PowerShell 難読化またはリモートメモリ実行",
      "summary": "PowerShell の -EncodedCommand またはリモート IEX メモリ実行を検出",
      "recommendation": "悪意あるペイロードの可能性が高い。隔離してコマンドを復号確認"
    },
    "AI-SHELL-001_httpIp": {
      "name": "高リスク平文／素の IP リモートスクリプトパイプ",
      "summary": "非 HTTPS の HTTP または素の IP（{host}）からのダウンロード即実行を検出",
      "recommendation": "極めて高リスク。直ちに隔離し実行しない"
    },
    "AI-SHELL-001_official": {
      "name": "公式信頼ドメインのリモートインストール",
      "summary": "既知の公式ドメイン {host}{agentHint} への HTTPS インストールコマンドを検出",
      "recommendation": "公式ベースライン許可リスト内。隔離不要。必要なら公式検証手順を確認"
    },
    "AI-SHELL-001_outofbound": {
      "name": "公式 Agent ディレクトリ外へのリモート実行（改ざん疑義）",
      "summary": "{agentName} 公式ディレクトリにベースライン外ホスト（{host}）へのリモートパイプ命令あり",
      "recommendation": "公式 Skill／コンポーネントの投毒・改ざんの可能性が高い。直ちに確認し隔離"
    },
    "AI-SHELL-001_script": {
      "name": "未知リモートスクリプトの直接パイプ実行",
      "summary": "未知の第三者ホスト（{host}）からスクリプトを取得して即実行",
      "recommendation": "実行前に対象 URL の内容を人手で確認"
    },
    "AI-SHELL-001_doc": {
      "name": "文書内の未知ドメインリモートインストール",
      "summary": "第三者ホスト（{host}）からダウンロードしてパイプ実行するインストール命令を含む",
      "recommendation": "実行前にスクリプトをダウンロードして内容と出所を確認"
    },
    "AI-OBF-001": {
      "name": "Base64 復号検証で隠れた悪意ペイロード",
      "summary": "Base64 を実復号した結果、隠された悪意指示／窃取／リモート実行を検出",
      "recommendation": "Base64 難読化の悪意コード／プロンプトの確度が高い。直ちに隔離"
    },
    "AI-OBF-002": {
      "name": "Base64 復号後の動的 eval／exec",
      "summary": "Base64 復号結果を eval／Function／exec に直接渡す危険パターンを検出",
      "recommendation": "復号後のコードを確認。出所不明の難読化スクリプトは実行しない"
    },
    "AI-UNI-001": {
      "name": "Unicode 不可視タグによるステガノグラフィ",
      "summary": "Skill／Markdown で悪意指示を隠すのに使われる Unicode Tags を {n} 個検出",
      "recommendation": "ステガノグラフィ投毒の確度が高い。隔離または不可視文字を除去"
    },
    "AI-UNI-002": {
      "name": "Unicode 双方向視覚欺瞞（Trojan Source）",
      "summary": "コードやプロンプトの見た目を欺く Bidi 制御文字を {n} 箇所検出",
      "recommendation": "安全なエディタで実際の文字順を確認し Bidi を除去"
    },
    "AI-UNI-003": {
      "name": "絵文字以外のゼロ幅文字の異常密集",
      "summary": "キーワード検出回避や隠しペイロードに使われ得る非絵文字ゼロ幅文字を {n} 個検出",
      "recommendation": "テキストの出所を確認。必要なら不可視文字を掃除して再読込"
    },
    "AI-MCP-001": {
      "name": "MCP 設定の高リスク Shell リモート実行",
      "summary": "MCP サービス「{serverName}」が Shell でリモート／難読化コマンドを実行",
      "recommendation": "直ちにこの MCP を無効化。mcpServers で出所不明のリモート Shell を動かさない"
    },
    "AI-MCP-002": {
      "name": "MCP サプライチェーンリスク：未固定リモート取得",
      "summary": "MCP サービス「{serverName}」が npx／uvx でリモート URL／Git から直接取得実行（サプライチェーン投毒リスク）",
      "recommendation": "公式パッケージ名と正確な版を固定するか、ローカルでソースを確認してから起動"
    },
    "AI-MCP-003": {
      "name": "MCP 高リスク環境変数プリロードハイジャック",
      "summary": "MCP サービス「{serverName}」が起動ハイジャック可能な環境変数 {key} を注入",
      "recommendation": "プリロードスクリプトの出所を確認。想定外なら直ちに削除"
    },
    "SIG-TAMPER-001": {
      "name": "公式 Agent 実行ファイルの署名異常（改ざん疑義）",
      "summary": "{agentName} 本体コンポーネントのデジタル署名検証失敗または証明書失効（status=0x{status}）",
      "recommendation": "公式バイナリの感染／パッチの可能性が高い。隔離し公式サイトから再インストール"
    },
    "YARA-TEST-001": {
      "name": "EICAR 標準アンチウイルス試験サンプル",
      "summary": "国際共通の EICAR 試験シグネチャに一致（スキャナ動作確認用）",
      "recommendation": "自作の試験ファイルなら無視するか、隔離して復元手順を確認"
    },
    "YARA-PS-001": {
      "name": "PowerShell ダウンロード／メモリ実行マルウェア特徴",
      "summary": "典型的な PowerShell Net.WebClient ダウンロード＋IEX メモリ読込、または非表示ウィンドウでのポリシー回避ダウンロード",
      "recommendation": "ドロッパーの可能性が高い。直ちに隔離"
    },
    "YARA-REV-001": {
      "name": "リバースシェル・バックドアペイロードの疑い",
      "summary": "典型的なクロスプラットフォーム・リバースシェルまたはソケット転送后门パターン",
      "recommendation": "直ちに隔離し、プロセスとタスクスケジューラを確認"
    },
    "YARA-STEAL-001": {
      "name": "ブラウザ資格情報窃取スクリプトの疑い",
      "summary": "ブラウザ資格情報 DB へのアクセスと DPAPI 復号または Webhook 送信の組み合わせ",
      "recommendation": "隔離し、保存済みブラウザパスワードと API キーを早急に変更"
    },
    "YARA-BAT-001": {
      "name": "不審なバッチ／MSHTA サイレントダウンロードドロッパー",
      "summary": "certutil／bitsadmin／mshta によるサイレント遠隔取得実行の典型手法",
      "recommendation": "スクリプトの出所を確認。信頼できない場合は直ちに隔離"
    }
  },
  "securityStage": {
    "discovering": "スキャン対象を検出中…",
    "scanning": "AI 静的監査と YARA-X シグネチャスキャンを実行中…"
  },
  "securityVerdict": {
    "amsiMalicious": "Windows AMSI が悪意あるスクリプトを確認！",
    "amsiClean": "Windows AMSI は既知の悪意スクリプトを検出しませんでした",
    "amsiDetailMalicious": "AMSI がこのスクリプトを悪意ありと判定（score={score}）。直ちに隔離してください。",
    "amsiNoteClean": "AMSI スクリプトメモリスキャン：ヒットなし。",
    "defenderMissing": "Windows Defender が検出されません",
    "defenderMissingTool": "MpCmdRun.exe が見つかりません。ローカル YARA-X と人手レビューに依存してください",
    "defenderClean": "Windows Defender / AMSI は既知のマルウェアを検出しませんでした",
    "defenderCleanDetail": "{amsiNote}Defender ファイルスキャン合格（終了コード 0）。従来型 AV は平文の AI プロンプト注入を通常検出しません。",
    "defenderHit": "Windows Defender が脅威を確認！",
    "defenderAbnormal": "Windows Defender 再確認が異常ステータスを返しました（code={code}）",
    "intelHit": "クラウド脅威インテリジェンスが悪意特徴に一致！",
    "intelMiss": "公開クラウド悪性 DB に未登録（ローカル AI 静的証拠と合わせて確認）",
    "malwareBazaarHit": "MalwareBazaar が既知悪性サンプルにヒット（家族：{family}）",
    "malwareBazaarMiss": "MalwareBazaar にこのファイルの SHA-256 はありません",
    "malwareBazaarStatus": "MalwareBazaar ステータス：{status}",
    "malwareBazaarFail": "MalwareBazaar 照会失敗：{error}",
    "threatFoxHit": "ThreatFox が悪性 C2/IOC ドメイン {host} にヒット（関連：{malware}）",
    "threatFoxMiss": "ThreatFox にドメイン {host} はありません",
    "threatFoxFail": "ThreatFox 照会失敗：{error}",
    "unknownFamily": "未分類",
    "unknownMalware": "不明な悪意活動",
    "yaraHitRule": "YARA シグネチャ規則 {ident} に一致",
    "yaraDefaultRec": "まず隔離し、誤検知でないことを確認してから完全削除",
    "yaraEvidence": "YARA 規則に一致: {ident}",
    "yaraPatterns": "一致シグネチャ: {patterns}",
    "multiSignalUpgrade": "{summary}（多信号リスクにより昇格）",
    "officialAgent": "公式 Agent",
    "baselineHint": "（{name} ベースライン内ドメイン）",
    "targetAiEcosystem": "ローカル AI Agent / Skill / MCP エコシステム",
    "targetQuickMalware": "ダウンロード · Temp · スタートアップ"
  },
  "errors": {
    "elevationRequired": "管理者権限または Windows 開発者モードが必要です",
    "cancelled": "操作がキャンセルされました",
    "inUse": "ディレクトリがプロセスに使用中です。関連アプリを終了して再試行",
    "diskCleanupLaunch": "Windows ディスククリーンアップを起動できません",
    "invalidSteamAppId": "無効な Steam AppId",
    "steamUninstallLaunch": "Steam アンインストールページを開けません",
    "illegalControlChars": "パスに不正な制御文字が含まれています",
    "cannotResolvePath": "対象パスを解決できません",
    "cannotOpenExplorer": "エクスプローラーを開けません",
    "absoluteDirOnly": "絶対ディレクトリパスのみ対応",
    "notValidDir": "対象は有効なディレクトリではありません",
    "cannotOpenDir": "ディレクトリを開けません",
    "pathPrefixFailed": "パス接頭辞の解析に失敗",
    "targetMissingParent": "転送先に親ディレクトリがありません",
    "sourceMissingParent": "転送元に親ディレクトリがありません",
    "junctionVerifyRollback": "Junction 先の検証に失敗。自動ロールバックしました",
    "restoreVerifyMismatch": "復元データの検証が一致しません。中止しました",
    "linkTargetChanged": "元の接続先が変更されています。安全のため手動で確認してください",
    "systemCompatLink": "Windows 組み込み互換リンクは管理対象にできません",
    "onlyDirJunction": "ディレクトリ Junction またはディレクトリシンボリックリンクのみ管理可能",
    "relativeSymlink": "相対パスのシンボリックリンクは未対応",
    "selectScanTarget": "先にスキャンするファイルまたはフォルダを選択してください",
    "invalidSha256": "無効な SHA-256 ハッシュ",
    "invalidSha256Digest": "無効な SHA-256 ダイジェスト",
    "quarantineSingleFile": "隔離できるのは単一ファイルのみ",
    "quarantineSizeLimit": "ファイルが隔離上限 100 MB を超えています。手動で対応",
    "quarantineHeaderCorrupt": "隔離ファイルヘッダが破損しています",
    "quarantineShaMismatch": "隔離 SHA-256 検証失敗。復元を拒否",
    "yaraFileTooLarge": "単一の YARA 規則ファイルは 2 MB 超不可",
    "yaraExtOnly": ".yar または .yara 規則ファイルのみインポート可能",
    "driveRootForbidden": "ドライブルートは移行不可。移動するとシステムが破綻します",
    "sourceNotFolder": "転送元が存在しないか、有効なフォルダではありません",
    "targetNotDriveRoot": "転送先をドライブルートにできません。サブフォルダを指定（例: D:\\CizhenyuClean\\...）",
    "sameVolume": "転送先と転送元が同一ボリュームのため C の空きを増やせません",
    "parentChildPaths": "転送元と転送先に親子関係があってはなりません",
    "targetNotEmpty": "転送先が既に存在し空ではありません。別パスを選んでください",
    "insufficientSpaceBuffered": "転送先の空き不足（10% または 256 MB の安全バッファ込み）",
    "notFound": "パスが存在しません: {path}",
    "protectedPath": "保護パスへの操作を拒否: {path}",
    "notReparsePoint": "対象は再解析ポイント（接続）ではないため削除拒否: {path}",
    "alreadyReparse": "パスまたは親が既に接続のため入れ子操作禁止: {path}",
    "containsChildReparse": "子接続を含むため誤コピー防止で中止: {path}",
    "invalidTarget": "不正な転送先: {detail}",
    "insufficientSpace": "空き容量不足（必要 {needed} バイト、利用可能 {available} バイト）",
    "verificationFailed": "検証失敗: {detail}",
    "recordNotFound": "台帳レコードがありません: {id}",
    "win32": "Windows API 呼び出し失敗 ({context}): code={code}",
    "io": "IO エラー: {detail}",
    "json": "JSON シリアライズエラー: {detail}",
    "pathMissingOrReparse": "パスが存在しないか再解析ポイントです: {path}",
    "restoreOverwrite": "元の場所に同名ファイルがあり上書き拒否: {path}",
    "sourceRenameFailed": "転送元の名前変更に失敗。他プロセスが使用中の可能性: {err}",
    "nonNtfsFs": "転送先ファイルシステムは {fs}。Junction 移行は NTFS/ReFS 推奨",
    "childReparseCount": "転送元に {n} 個の子接続があり誤コピー防止で中止",
    "processesInUse": "{n} 個のプロセスがこのディレクトリを使用中の可能性。関連ソフトを終了してから",
    "copyMismatch": "転送元（{srcFiles} ファイル / {srcBytes} バイト）とコピー（{dstFiles} ファイル / {dstBytes} バイト）が不一致",
    "yaraCompile": "内蔵 YARA 規則のコンパイル失敗: {detail}",
    "yaraSyntax": "YARA 構文検証失敗: {detail}"
  },
  "shortcutLoc": {
    "desktop": "デスクトップ",
    "startMenu": "スタートメニュー",
    "taskbar": "タスクバー固定",
    "publicDesktop": "パブリックデスクトップ",
    "publicStartMenu": "パブリックスタートメニュー"
  }
} as const
