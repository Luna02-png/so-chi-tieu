#!/usr/bin/env python3
"""Tạo bản APK riêng cho một gia đình: thêm assets/family.json {url,key} vào APK chung (chưa ký lại).
Dùng: python3 tests/inject.py in.apk out-unsigned.apk URL KEY   → sau đó ký bằng uber-apk-signer với release.jks"""
import json, sys, zipfile
src, dst, url, key = sys.argv[1:5]
with zipfile.ZipFile(src) as zi, zipfile.ZipFile(dst, 'w') as zo:
    for info in zi.infolist():
        n = info.filename
        if n.startswith('META-INF/') and n.split('/')[-1].upper().endswith(('.SF', '.RSA', '.EC', '.DSA', 'MANIFEST.MF')):
            continue                      # bỏ chữ ký cũ (v1); chữ ký v2/v3 nằm ngoài các mục zip nên tự mất
        if n == 'assets/family.json':
            continue
        ni = zipfile.ZipInfo(n, date_time=info.date_time)
        ni.compress_type = info.compress_type   # giữ nguyên: resources.arsc phải để không nén
        ni.external_attr = info.external_attr
        zo.writestr(ni, zi.read(n))
    fi = zipfile.ZipInfo('assets/family.json', date_time=(2026, 1, 1, 0, 0, 0))
    fi.compress_type = zipfile.ZIP_DEFLATED
    zo.writestr(fi, json.dumps({'url': url, 'key': key}, ensure_ascii=False))
print('ok', dst)
