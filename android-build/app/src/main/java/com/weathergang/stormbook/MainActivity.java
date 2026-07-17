package com.weathergang.stormbook;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.app.ActivityCompat;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

/**
 * Обёртка StormBook: полноэкранный WebView, загружающий index.html из assets.
 * Включены localStorage, автозапуск медиа (для видео-заставки XCollider),
 * камера/микрофон (звонки Jitsi) и выбор файла (загрузка фото в чат).
 */
public class MainActivity extends AppCompatActivity {

    private WebView webView;
    private ValueCallback<Uri[]> filePathCallback;
    private ActivityResultLauncher<Intent> fileChooserLauncher;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // Запрашиваем камеру/микрофон заранее, чтобы звонки работали.
        String[] perms = { Manifest.permission.CAMERA, Manifest.permission.RECORD_AUDIO };
        boolean needRequest = false;
        for (String p : perms) {
            if (ActivityCompat.checkSelfPermission(this, p) != PackageManager.PERMISSION_GRANTED) {
                needRequest = true;
                break;
            }
        }
        if (needRequest) {
            ActivityCompat.requestPermissions(this, perms, 100);
        }

        fileChooserLauncher = registerForActivityResult(
                new ActivityResultContracts.StartActivityForResult(),
                result -> {
                    if (filePathCallback == null) return;
                    Uri[] results = null;
                    if (result.getResultCode() == Activity.RESULT_OK && result.getData() != null) {
                        Intent data = result.getData();
                        if (data.getDataString() != null) {
                            results = new Uri[]{ Uri.parse(data.getDataString()) };
                        } else if (data.getClipData() != null) {
                            int count = data.getClipData().getItemCount();
                            results = new Uri[count];
                            for (int i = 0; i < count; i++) {
                                results[i] = data.getClipData().getItemAt(i).getUri();
                            }
                        }
                    }
                    filePathCallback.onReceiveValue(results);
                    filePathCallback = null;
                });

        webView = new WebView(this);
        setContentView(webView);
        applyWindowInsets(webView);
        enterImmersiveMode();

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false); // автозапуск видео-заставки
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(true);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setJavaScriptCanOpenWindowsAutomatically(true);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);

        webView.setWebViewClient(new WebViewClient());
        webView.setWebChromeClient(new WebChromeClient() {
            // Разрешаем WebRTC-запросы камеры/микрофона (звонки Jitsi).
            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                runOnUiThread(() -> request.grant(request.getResources()));
            }

            // Выбор файла (input type=file) — загрузка фото/видео в чат.
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                             FileChooserParams params) {
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                }
                filePathCallback = callback;
                Intent intent = params.createIntent();
                intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                try {
                    fileChooserLauncher.launch(intent);
                } catch (Exception e) {
                    filePathCallback = null;
                    return false;
                }
                return true;
            }
        });

        webView.loadUrl("file:///android_asset/index.html");
    }

    /**
     * Отступы под системные панели.
     *
     * С targetSdk 35 Android 15 принудительно включает edge-to-edge: окно занимает
     * весь экран, и без отступов шапка приложения уезжает под статус-бар, а нижние
     * элементы — под навигационную панель. Поэтому отступы задаём сами; в них видно
     * windowBackground (чёрный), то есть внешне всё как до перехода на 35.
     *
     * Отступ под клавиатуру задаём здесь же, не полагаясь на
     * windowSoftInputMode="adjustResize" в манифесте. Insets приходят
     * относительно окна, поэтому max() верен в обоих случаях: если окно сжимается
     * само, ime.bottom = 0 и остаётся отступ под панель навигации; если не
     * сжимается — ime.bottom равен высоте клавиатуры. Складывать их нельзя:
     * клавиатура рисуется поверх панели навигации.
     *
     * По той же причине нет двойного отступа до API 35: там окно не заходит под
     * панели, и insets приходят нулевые.
     *
     * displayCutout обязателен: с targetSdk 35 layoutInDisplayCutoutMode
     * принудительно трактуется как ALWAYS, что бы ни стояло в манифесте.
     */
    private void applyWindowInsets(WebView view) {
        ViewCompat.setOnApplyWindowInsetsListener(view, (v, windowInsets) -> {
            Insets bars = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            Insets ime = windowInsets.getInsets(WindowInsetsCompat.Type.ime());
            v.setPadding(bars.left, bars.top, bars.right, Math.max(bars.bottom, ime.bottom));
            return WindowInsetsCompat.CONSUMED;
        });
    }

    /**
     * Иммерсивный полноэкранный режим (как в YouTube/играх): статус-бар и
     * навигационная панель скрыты, контент занимает весь экран. Свайп от края
     * временно показывает панели поверх контента (не сдвигая его), и они сами
     * прячутся обратно — обычное поведение BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE.
     * Это то же самое, что раньше «съедало» полосу снизу на планшете в альбоме:
     * applyWindowInsets всё ещё отступает под displayCutout и клавиатуру, но
     * insets от systemBars() теперь приходят нулевыми, пока панели скрыты.
     */
    private void enterImmersiveMode() {
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        WindowInsetsControllerCompat controller =
                WindowCompat.getInsetsController(getWindow(), webView);
        controller.setSystemBarsBehavior(
                WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        controller.hide(WindowInsetsCompat.Type.systemBars());
    }

    // Панели возвращаются системой при возврате фокуса окну (например, после
    // сворачивания приложения) — прячем их обратно тем же способом.
    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) enterImmersiveMode();
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }
}
