"""Android ve iOS projelerine simge, açılış görseli, yatay kilit, tam ekran ve geri tuşunu uygular.
Kullanım: python tools/build_native.py   (npx cap add android / ios sonrasında)"""
import os, re, math
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
AN, IO = R + '/android/app/src/main/', R + '/ios/App/App/'
GOLD, RED, DARK = (236, 217, 171), (150, 40, 30), (18, 16, 13)

def bez(a, b, c, n=60): return [tuple((1-t)**2*a[i]+2*(1-t)*t*b[i]+t*t*c[i] for i in (0, 1)) for t in (k/n for k in range(n+1))]
STROKES = [[(50, 16), (50, 84)], bez((26, 34), (50, 58), (74, 34)), [(30, 84), (70, 84)]]
def emblem(S, k, col, w=10):
    """Uçkale damgası (ok-yay), saydam zeminde"""
    A = 3; im = Image.new('L', (S*A, S*A)); d = ImageDraw.Draw(im); f = lambda p: ((p[0]-50)*k*S*A/100+S*A/2, (p[1]-50)*k*S*A/100+S*A/2); r = w*k*S*A/200
    for s in STROKES:
        q = [f(p) for p in s]; d.line(q, fill=255, width=int(2*r), joint='curve')
        for x, y in (q if len(q) > 2 else [q[0], q[-1]]): d.ellipse((x-r, y-r, x+r, y+r), fill=255)
    m = im.resize((S, S), Image.LANCZOS); o = Image.new('RGBA', (S, S), col+(0,)); o.putalpha(m); return o
def ground(S):
    y, x = np.mgrid[0:S, 0:S]/S; g = 1.12-.62*np.hypot(x-.5, y-.36); rs = np.random.default_rng(3); n = rs.normal(0, .018, (S, S)); weave = .02*np.sin(y*S*math.pi/3.2)
    return Image.fromarray((np.clip(np.array(RED)/255*(g+n+weave)[..., None], 0, 1)*255).astype('uint8')).convert('RGBA')
def shaded(S, k):
    e = emblem(S, k, GOLD); sh = Image.new('RGBA', (S, S), (0, 0, 0, 0)); sh.paste((30, 6, 4, 150), (0, int(S*.014)), e.split()[3]); sh = sh.filter(ImageFilter.GaussianBlur(S*.012)); return Image.alpha_composite(sh, e)
def icon(S, k=.74, frame=True):
    im = ground(S)
    if frame:
        d = ImageDraw.Draw(im); a = int(S*.055); d.rounded_rectangle((a, a, S-a, S-a), radius=int(S*.13), outline=GOLD+(255,), width=max(1, int(S*.014)))
    return Image.alpha_composite(im, shaded(S, k))
def cut(im, rad):
    S = im.size[0]; m = Image.new('L', (S*3, S*3)); ImageDraw.Draw(m).rounded_rectangle((0, 0, S*3-1, S*3-1), radius=int(S*3*rad), fill=255); im = im.copy(); im.putalpha(m.resize((S, S), Image.LANCZOS)); return im
def splash(w, h):
    im = Image.new('RGBA', (w, h), DARK+(255,)); s = int(min(w, h)*.34)//2*2; e = emblem(s, .9, GOLD); im.alpha_composite(e, ((w-s)//2, (h-s)//2)); return im.convert('RGB')
def rw(p, f):
    s = open(p, encoding='utf8').read(); t = f(s); open(p, 'w', encoding='utf8', newline='\n').write(t)
def sub(s, a, b):
    if b in s: return s
    assert a in s, a; return s.replace(a, b, 1)

if os.path.isdir(AN):
    big = icon(1024)
    for n, s in dict(mdpi=48, hdpi=72, xhdpi=96, xxhdpi=144, xxxhdpi=192).items():
        d = AN+f'res/mipmap-{n}/'; cut(big, .2).resize((s, s), Image.LANCZOS).save(d+'ic_launcher.png'); cut(icon(1024, .62, False), .5).resize((s, s), Image.LANCZOS).save(d+'ic_launcher_round.png'); f = round(s*2.25); shaded(1024, .44).resize((f, f), Image.LANCZOS).save(d+'ic_launcher_foreground.png')
    rw(AN+'res/values/ic_launcher_background.xml', lambda s: re.sub(r'#[0-9A-Fa-f]{6,8}', '#8E2A1F', s))
    for d in os.listdir(AN+'res'):
        p = AN+f'res/{d}/splash.png'
        if os.path.exists(p): splash(*Image.open(p).size).save(p, optimize=True)
    rw(AN+'AndroidManifest.xml', lambda s: sub(sub(sub(s, 'android:launchMode="singleTask"', 'android:launchMode="singleTask"\n            android:screenOrientation="sensorLandscape"\n            android:resizeableActivity="false"'), 'android:supportsRtl="true"', 'android:supportsRtl="true"\n        android:hardwareAccelerated="true"\n        android:appCategory="game"'), '    <uses-permission android:name="android.permission.INTERNET" />', '    <uses-permission android:name="android.permission.INTERNET" />\n    <uses-permission android:name="android.permission.VIBRATE" />\n    <uses-feature android:glEsVersion="0x00030000" android:required="true" />'))
    rw(AN+'res/values/styles.xml', lambda s: sub(sub(s, '<item name="android:background">@null</item>', '<item name="android:background">@null</item>\n        <item name="android:windowBackground">@color/zemin</item>\n        <item name="android:windowLayoutInDisplayCutoutMode" tools:targetApi="o_mr1">shortEdges</item>'), '<item name="android:background">@drawable/splash</item>', '<item name="windowSplashScreenBackground">@color/zemin</item>\n        <item name="windowSplashScreenAnimatedIcon">@mipmap/ic_launcher_foreground</item>\n        <item name="postSplashScreenTheme">@style/AppTheme.NoActionBar</item>').replace('<resources>', '<resources xmlns:tools="http://schemas.android.com/tools">'))
    open(AN+'res/values/colors.xml', 'w', encoding='utf8').write('<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="colorPrimary">#8E2A1F</color>\n    <color name="colorPrimaryDark">#12100D</color>\n    <color name="colorAccent">#C99A4A</color>\n    <color name="zemin">#12100D</color>\n</resources>\n')
    open(AN+'java/com/sancakbeyi/oyun/MainActivity.java', 'w', encoding='utf8').write('''package com.sancakbeyi.oyun;

import android.os.Bundle;
import android.view.WindowManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        tamEkran();
        // Bellek darlığında sistem oyun motorunu kapatırsa çökmek yerine yeniden aç; sefer kayıttan sürer.
        if (getBridge() != null) getBridge().addWebViewListener(new WebViewListener() {
            @Override
            public boolean onRenderProcessGone(WebView webView, RenderProcessGoneDetail detail) {
                getWindow().getDecorView().post(MainActivity.this::recreate);
                return true;
            }
        });
        // Geri tuşunu önce oyun karşılar; ana menüdeyse uygulama arka plana gider.
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (getBridge() == null || getBridge().getWebView() == null) { moveTaskToBack(true); return; }
                getBridge().getWebView().evaluateJavascript("!!(window.app&&app.geri&&app.geri())", r -> { if (!"true".equals(r)) moveTaskToBack(true); });
            }
        });
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) tamEkran();
    }

    private void tamEkran() {
        WindowInsetsControllerCompat c = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        c.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        c.hide(WindowInsetsCompat.Type.systemBars());
    }
}
''')
if os.path.isdir(IO):
    X = IO+'Assets.xcassets/'; icon(1024, .74, False).convert('RGB').save(X+'AppIcon.appiconset/AppIcon-512@2x.png'); sp = splash(2732, 2732)
    for n in os.listdir(X+'Splash.imageset'):
        if n.endswith('.png'): sp.save(X+'Splash.imageset/'+n, optimize=True)
    def plist(s):
        s = re.sub(r'\t\t<string>UIInterfaceOrientationPortrait(UpsideDown)?</string>\n', '', s); s = s.replace('<string>armv7</string>', '<string>arm64</string>').replace('<string>en</string>', '<string>tr</string>')
        if 'UIStatusBarHidden' not in s: s = s.replace('\t<key>UIViewControllerBasedStatusBarAppearance</key>\n\t<true/>', '\t<key>UIRequiresFullScreen</key>\n\t<true/>\n\t<key>UIStatusBarHidden</key>\n\t<true/>\n\t<key>UIViewControllerBasedStatusBarAppearance</key>\n\t<true/>\n\t<key>LSApplicationCategoryType</key>\n\t<string>public.app-category.strategy-games</string>')
        return s
    rw(IO+'Info.plist', plist)
    open(IO+'CapacitorView.swift', 'w', encoding='utf8').write('''import SwiftUI
import UIKit
import Capacitor

/// Yatay, tam ekran oyun görünümü: durum çubuğu ve ana ekran çizgisi gizli, kenar hareketleri ikinci dokunuşta çalışır.
final class OyunViewController: CAPBridgeViewController {
    override var prefersStatusBarHidden: Bool { true }
    override var prefersHomeIndicatorAutoHidden: Bool { true }
    override var preferredScreenEdgesDeferringSystemGestures: UIRectEdge { .all }
    override var supportedInterfaceOrientations: UIInterfaceOrientationMask { .landscape }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        UIApplication.shared.isIdleTimerDisabled = true
    }
}

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        OyunViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}
''')
icon(512).save(R+'/tools/simge.png'); print('tamam')
