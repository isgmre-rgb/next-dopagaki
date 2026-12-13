#!/usr/bin/env python3
"""ねくすてドパガキ の Android APK を作る。

原作「Next Stage DOPA」の APK（WebView で assets/ のページを表示するだけの小さなアプリ）を土台にして、
- assets/ をこのリポジトリのゲームに差し替え
- アプリ名・パッケージ名・バージョン名・アイコンの色を書き換え（原作と並べてインストールできる）
- 署名し直す（apksig: v2。Android 7 以降で動く）
を行う。Android SDK は不要（Python 3 と Java 17+ だけ）。

使い方:
  python3 android/build_apk.py --base 原作.apk --keystore my.p12 --storepass-file pass.txt \
      --apksig apksig-2.3.0.jar --out next-dopagaki.apk [--questions questions.json]

  --questions を付けると、その問題ファイルを assets/questions.json として同梱する（個人用ビルド向け）。
  apksig は https://repo1.maven.org/maven2/com/android/tools/build/apksig/2.3.0/ から取れる。
"""
import argparse, os, struct, subprocess, sys, tempfile, zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WEB_FILES = ['index.html', 'manifest.webmanifest', 'icon.svg', 'sw.js', 'css/style.css',
             'js/app.js', 'js/logic.js', 'js/fx.js', 'js/questions.js']

# 文字列は同じ長さで置き換える（バイナリXMLの文字列プールをずらさずに済む）
MANIFEST_PATCH = [('ドパステ', 'ドパガキ'), ('jp.nextstage.dopa', 'jp.nextstage.gaki'), ('2.2-dopa', '1.0-gaki')]
# アイコン（ベクター）の色: 背景 / 四角 / 文字
ICON_COLORS = [(0xff101610, 0xff0c0620), (0xffd4f77e, 0xffff4fd8), (0xff172011, 0xff2a0b3d)]


def patch_manifest(data):
    for old, new in MANIFEST_PATCH:
        assert len(old) == len(new)
        o, n = old.encode('utf-16le'), new.encode('utf-16le')
        if data.count(o) != 1:
            sys.exit(f'AndroidManifest.xml に "{old}" が1つだけ見つかりませんでした。原作APKのバージョンが違うかもしれません。')
        data = data.replace(o, n)
    return data


def patch_icon(data):
    for old, new in ICON_COLORS:
        for t in (0x1c, 0x1d, 0x1e, 0x1f):   # 色の型（#argb8 など）
            o, n = struct.pack('<HBBI', 8, 0, t, old), struct.pack('<HBBI', 8, 0, t, new)
            if data.count(o) == 1:
                data = data.replace(o, n)
                break
        else:
            print(f'注意: アイコンの色 {old:#x} が見つからないので元のまま')
    return data


def write_aligned(zout, name, data, stored):
    """非圧縮のエントリは4バイト境界にそろえる（resources.arsc に必須）。"""
    info = zipfile.ZipInfo(name, date_time=(2026, 1, 1, 0, 0, 0))
    info.compress_type = zipfile.ZIP_STORED if stored else zipfile.ZIP_DEFLATED
    info.create_system = 0
    if stored:
        offset = zout.fp.tell() + 30 + len(name.encode())
        pad = (-(offset + 6)) % 4
        info.extra = struct.pack('<HHH', 0xD935, 2 + pad, 4) + b'\0' * pad
    zout.writestr(info, data)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--base', required=True, help='原作の APK')
    ap.add_argument('--keystore', required=True, help='署名用の PKCS12 キーストア')
    ap.add_argument('--storepass-file', required=True, help='キーストアのパスワードを書いたファイル')
    ap.add_argument('--alias', default='dopagaki')
    ap.add_argument('--apksig', required=True, help='apksig-2.3.0.jar のパス')
    ap.add_argument('--questions', help='同梱する questions.json（任意）')
    ap.add_argument('--out', default='next-dopagaki.apk')
    a = ap.parse_args()

    base = zipfile.ZipFile(a.base)
    names = base.namelist()
    for need in ('AndroidManifest.xml', 'classes.dex', 'resources.arsc'):
        if need not in names:
            sys.exit(f'{a.base} に {need} がありません')

    tmp = tempfile.mkdtemp()
    unsigned = os.path.join(tmp, 'unsigned.apk')
    with zipfile.ZipFile(unsigned, 'w') as z:
        write_aligned(z, 'AndroidManifest.xml', patch_manifest(base.read('AndroidManifest.xml')), False)
        write_aligned(z, 'resources.arsc', base.read('resources.arsc'), True)
        for n in names:
            if n.startswith('res/'):
                d = base.read(n)
                write_aligned(z, n, patch_icon(d) if n.endswith('icon.xml') else d, False)
        write_aligned(z, 'classes.dex', base.read('classes.dex'), False)
        for f in WEB_FILES:
            with open(os.path.join(ROOT, f), 'rb') as fh:
                write_aligned(z, 'assets/' + f, fh.read(), False)
        if a.questions:
            with open(a.questions, 'rb') as fh:
                write_aligned(z, 'assets/questions.json', fh.read(), False)

    signer = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'Sign.java')
    # apksig 2.3.0 は JDK 内部のクラスを使うので公開設定が必要
    exports = [f'--add-exports=java.base/sun.security.{m}=ALL-UNNAMED' for m in ('x509', 'pkcs', 'util')]
    subprocess.run(['java', *exports, '-cp', a.apksig, signer, a.keystore, a.storepass_file, a.alias, unsigned, a.out], check=True)
    print(f'できました: {a.out} ({os.path.getsize(a.out) // 1024} KB)')


if __name__ == '__main__':
    main()
