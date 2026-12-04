package vn.sochitieu;

import android.app.Activity;
import android.app.KeyguardManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.IntentFilter;
import android.graphics.drawable.ColorDrawable;
import android.os.Handler;
import android.os.Looper;
import android.widget.TextClock;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.text.Editable;
import android.text.InputType;
import android.text.TextWatcher;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.view.inputmethod.InputMethodManager;
import android.widget.AdapterView;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.EditText;
import android.widget.HorizontalScrollView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.Spinner;
import android.widget.TextView;


import java.util.ArrayList;
import java.util.List;

/**
 * Bảng ghi nhanh hiện ĐÈ LÊN MÀN HÌNH KHOÁ (không cần mở khoá): Chi/Thu + Danh mục + Số tiền (+ ghi chú).
 * Chỉ cho THÊM khoản, không hiện số liệu của sổ. Mở từ thông báo ghim "Sổ chi tiêu · ghi nhanh".
 */
public class QuickAddActivity extends Activity {
    static final String OTHER = "Khác (danh mục mới)…";
    private static final int BLUE = 0xFF1240E0, RED = 0xFFC8321F, GREEN = 0xFF127A45, INK = 0xFF0B0D12, MUTE = 0xFF5B6270, LINE = 0xFFD6DCEC;

    private boolean thu = false;
    private Button bChi, bThu, bSave;
    private Spinner spCat;
    private EditText etNew, etAmt, etNote;
    private TextView tvMsg;
    private boolean formatting = false;
    private boolean lockMode = false;
    private BroadcastReceiver rx;
    private final Handler h = new Handler(Looper.getMainLooper());
    static volatile boolean shown = false;
    private TextView dateTv;
    private static final String[] THU = {"Chủ Nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"};

    /** VD: "Thứ Sáu, 04/12/2026" — luôn tiếng Việt, không phụ thuộc ngôn ngữ máy. */
    static String viDate() {
        java.util.Calendar c = java.util.Calendar.getInstance();
        return String.format(java.util.Locale.US, "%s, %02d/%02d/%04d", THU[c.get(java.util.Calendar.DAY_OF_WEEK) - 1],
                c.get(java.util.Calendar.DAY_OF_MONTH), c.get(java.util.Calendar.MONTH) + 1, c.get(java.util.Calendar.YEAR));
    }

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        lockMode = getIntent() != null && getIntent().getBooleanExtra("lock", false);
        if (Build.VERSION.SDK_INT >= 27) setShowWhenLocked(true);
        else getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED);
        // Nền là hình nền máy + lớp tối, giống màn hình khoá
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WALLPAPER);
        getWindow().setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
        getWindow().setStatusBarColor(Color.TRANSPARENT);
        getWindow().setNavigationBarColor(0xFF111318);
        // Khoá máy: không tự bật bàn phím (chạm vào ô số tiền mới hiện). Mở từ thông báo: bật bàn phím luôn.
        getWindow().setSoftInputMode((lockMode ? WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_HIDDEN : WindowManager.LayoutParams.SOFT_INPUT_STATE_VISIBLE)
                | WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        setContentView(build());
        refreshCats();
        if (!lockMode) etAmt.requestFocus();

        // Mở khoá máy (vân tay, khuôn mặt, mã PIN) → đóng bảng để vào máy như bình thường
        rx = new BroadcastReceiver() {
            @Override public void onReceive(Context c, Intent i) {
                if (Intent.ACTION_USER_PRESENT.equals(i.getAction())) { android.util.Log.i("SoChiTieuLock", "unlocked -> close"); finish(); }
                else if (Intent.ACTION_SCREEN_ON.equals(i.getAction()) && lockMode)
                    h.postDelayed(() -> { if (!locked(QuickAddActivity.this)) { android.util.Log.i("SoChiTieuLock", "not locked -> close"); finish(); } }, 600);
            }
        };
        IntentFilter f = new IntentFilter(Intent.ACTION_USER_PRESENT);
        f.addAction(Intent.ACTION_SCREEN_ON);
        registerReceiver(rx, f);
    }

    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        setIntent(i);
        if (i != null && i.getBooleanExtra("lock", false)) lockMode = true;
    }

    @Override protected void onResume() { super.onResume(); shown = true; android.util.Log.i("SoChiTieuLock", "panel resumed lock=" + lockMode); }
    @Override protected void onPause() { super.onPause(); shown = false; }

    @Override
    protected void onDestroy() {
        shown = false;
        if (rx != null) try { unregisterReceiver(rx); } catch (Exception ignored) {}
        h.removeCallbacksAndMessages(null);
        super.onDestroy();
    }

    private int dp(float v) { return (int) TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics()); }

    private GradientDrawable box(int fill, int stroke) {
        GradientDrawable g = new GradientDrawable();
        g.setCornerRadius(dp(12));
        g.setColor(fill);
        if (stroke != 0) g.setStroke(dp(1.5f), stroke);
        return g;
    }

    private TextView label(String t) {
        TextView v = new TextView(this);
        v.setText(t);
        v.setTextColor(MUTE);
        v.setTextSize(13);
        v.setPadding(0, dp(10), 0, dp(3));
        return v;
    }

    private EditText input(String hint, int type, float size) {
        EditText e = new EditText(this);
        e.setHint(hint);
        e.setHintTextColor(0xFF9AA1AE);
        e.setInputType(type);
        e.setTextSize(size);
        e.setTextColor(INK);
        e.setBackground(box(Color.WHITE, LINE));
        e.setPadding(dp(12), dp(7), dp(12), dp(7));
        return e;
    }

    private Button button(String t, int fill, int textColor, int stroke) {
        Button btn = new Button(this);
        btn.setText(t);
        btn.setAllCaps(false);
        btn.setTextSize(16);
        btn.setTypeface(Typeface.DEFAULT_BOLD);
        btn.setTextColor(textColor);
        btn.setBackground(box(fill, stroke));
        btn.setMinHeight(dp(48));
        return btn;
    }

    private TextView white(String t, float size, boolean bold) {
        TextView v = new TextView(this);
        v.setText(t);
        v.setTextColor(Color.WHITE);
        v.setTextSize(size);
        if (bold) v.setTypeface(Typeface.DEFAULT_BOLD);
        v.setGravity(Gravity.CENTER_HORIZONTAL);
        v.setShadowLayer(dp(3), 0, dp(1), 0x99000000);
        return v;
    }

    private View build() {
        ScrollView sv = new ScrollView(this);
        sv.setBackgroundColor(0x8C000000); // lớp tối trên hình nền
        sv.setFillViewport(true);
        LinearLayout page = new LinearLayout(this);
        page.setOrientation(LinearLayout.VERTICAL);
        page.setGravity(Gravity.CENTER_HORIZONTAL);
        page.setPadding(dp(16), dp(28), dp(16), dp(12));
        sv.addView(page, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        // Tiêu đề
        page.addView(white("GHI NHANH CHI TIÊU", 22, true));
        String book = Store.get(this, "bookName", "");
        TextView sub = white(book.isEmpty() ? "không cần mở khoá máy" : "Sổ: " + book, 13, false);
        sub.setAlpha(0.85f);
        sub.setPadding(0, dp(2), 0, dp(12));
        page.addView(sub);

        // Thẻ trắng chứa bảng nhập
        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);
        col.setPadding(dp(14), dp(14), dp(14), dp(14));
        GradientDrawable card = new GradientDrawable();
        card.setCornerRadius(dp(18));
        card.setColor(0xFFF4F6FC);
        col.setBackground(card);
        col.setElevation(dp(6));
        page.addView(col, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        LinearLayout tt = new LinearLayout(this);
        bChi = button("− Khoản chi", RED, Color.WHITE, 0);
        bThu = button("+ Khoản thu", Color.WHITE, INK, LINE);
        LinearLayout.LayoutParams half = new LinearLayout.LayoutParams(0, dp(46), 1);
        half.setMargins(0, 0, dp(6), 0);
        tt.addView(bChi, half);
        LinearLayout.LayoutParams half2 = new LinearLayout.LayoutParams(0, dp(46), 1);
        half2.setMargins(dp(6), 0, 0, 0);
        tt.addView(bThu, half2);
        col.addView(tt);
        bChi.setOnClickListener(v -> setType(false));
        bThu.setOnClickListener(v -> setType(true));

        // Ô 1: Danh mục
        col.addView(label("Danh mục"));
        spCat = new Spinner(this);
        spCat.setBackground(box(Color.WHITE, LINE));
        spCat.setPadding(dp(6), dp(4), dp(6), dp(4));
        col.addView(spCat, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(48)));
        etNew = input("Tên danh mục mới (VD: Học phí, Quà tặng)", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES, 17);
        etNew.setVisibility(View.GONE);
        LinearLayout.LayoutParams lpNew = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lpNew.setMargins(0, dp(8), 0, 0);
        col.addView(etNew, lpNew);
        spCat.setOnItemSelectedListener(new AdapterView.OnItemSelectedListener() {
            @Override public void onItemSelected(AdapterView<?> p, View v, int pos, long id) {
                boolean other = OTHER.equals(p.getItemAtPosition(pos));
                etNew.setVisibility(other ? View.VISIBLE : View.GONE);
                if (other) etNew.requestFocus();
            }
            @Override public void onNothingSelected(AdapterView<?> p) { }
        });

        // Ô 2: Số tiền
        col.addView(label("Số tiền (đồng)"));
        etAmt = input("0", InputType.TYPE_CLASS_NUMBER, 28);
        etAmt.setTypeface(Typeface.DEFAULT_BOLD);
        col.addView(etAmt);
        etAmt.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int a, int c, int d) { }
            @Override public void onTextChanged(CharSequence s, int a, int c, int d) { }
            @Override public void afterTextChanged(Editable s) {
                if (formatting) return;
                formatting = true;
                long n = QuickAdd.digits(s.toString());
                String f = n > 0 ? QuickAdd.dots(n) : "";
                if (!f.equals(s.toString())) { etAmt.setText(f); etAmt.setSelection(f.length()); }
                formatting = false;
            }
        });
        HorizontalScrollView hs = new HorizontalScrollView(this);
        hs.setHorizontalScrollBarEnabled(false);
        LinearLayout chips = new LinearLayout(this);
        chips.setPadding(0, dp(6), 0, 0);
        long[] add = {10000, 20000, 50000, 100000, 200000, 500000};
        for (long v : add) chips.addView(chip("+" + Store.shortMoney(v), () -> setAmt(amt() + v)));
        chips.addView(chip("×1.000", () -> setAmt(amt() * 1000)));
        chips.addView(chip("Xoá", () -> setAmt(0)));
        hs.addView(chips);
        col.addView(hs);

        col.addView(label("Ghi chú (không bắt buộc)"));
        etNote = input("VD: cơm trưa, đổ xăng…", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES, 16);
        col.addView(etNote);

        tvMsg = new TextView(this);
        tvMsg.setTextSize(14);
        tvMsg.setPadding(0, dp(8), 0, 0);
        tvMsg.setTextColor(RED);
        tvMsg.setVisibility(View.GONE);
        col.addView(tvMsg);

        LinearLayout act = new LinearLayout(this);
        act.setPadding(0, dp(10), 0, 0);
        Button bCancel = button("Huỷ", Color.WHITE, INK, LINE);
        bSave = button("Lưu", BLUE, Color.WHITE, 0);
        act.addView(bCancel, new LinearLayout.LayoutParams(half));
        act.addView(bSave, new LinearLayout.LayoutParams(half2));
        col.addView(act);
        bCancel.setOnClickListener(v -> finish());
        bSave.setOnClickListener(v -> save());

        // Ngày giờ: nằm giữa, ngay dưới bảng
        TextClock time = new TextClock(this);
        time.setFormat24Hour("HH:mm");
        time.setFormat12Hour("HH:mm");
        time.setTextColor(Color.WHITE);
        time.setTextSize(48);
        time.setGravity(Gravity.CENTER_HORIZONTAL);
        time.setShadowLayer(dp(3), 0, dp(1), 0x99000000);
        time.setPadding(0, dp(14), 0, 0);
        page.addView(time, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        dateTv = white(viDate(), 16, false);
        page.addView(dateTv, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        time.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int a, int c, int d) { }
            @Override public void onTextChanged(CharSequence s, int a, int c, int d) { }
            @Override public void afterTextChanged(Editable e) { if (dateTv != null) dateTv.setText(viDate()); }
        });

        // Ô trống phía dưới (thấy hình nền), chiếm phần còn lại của màn hình
        View empty = new View(this);
        empty.setMinimumHeight(dp(120));
        page.addView(empty, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));

        return sv;
    }

    // Vuốt lên ở bất kỳ đâu → hiện ô mật khẩu / vân tay của máy (dễ thao tác khi đang đi đường)
    private float downX, downY;
    private long downT;
    private boolean swiped;

    private boolean imeVisible() {
        if (Build.VERSION.SDK_INT >= 30) {
            android.view.WindowInsets wi = getWindow().getDecorView().getRootWindowInsets();
            return wi != null && wi.isVisible(android.view.WindowInsets.Type.ime());
        }
        return false;
    }

    @Override
    public boolean dispatchTouchEvent(android.view.MotionEvent e) {
        int a = e.getActionMasked();
        if (a == android.view.MotionEvent.ACTION_DOWN) {
            downX = e.getRawX(); downY = e.getRawY(); downT = e.getEventTime(); swiped = false;
        } else if ((a == android.view.MotionEvent.ACTION_MOVE || a == android.view.MotionEvent.ACTION_UP) && !swiped && !imeVisible()) {
            float dy = downY - e.getRawY(), dx = Math.abs(e.getRawX() - downX);
            long dt = Math.max(1, e.getEventTime() - downT);
            // vuốt nhanh lên (≥ 0,4 dp/ms, đủ 120 dp) mới tính là mở khoá; kéo chậm vẫn là cuộn bình thường
            if (dy > dp(120) && dx < dy * 0.6f && dy / dt >= dp(100) / 250f && dt < 1500) {
                swiped = true;
                android.view.MotionEvent c = android.view.MotionEvent.obtain(e);
                c.setAction(android.view.MotionEvent.ACTION_CANCEL);
                super.dispatchTouchEvent(c);
                c.recycle();
                android.util.Log.i("SoChiTieuLock", "swipe up -> unlock");
                unlockPhone();
                return true;
            }
        }
        if (swiped) return true;
        return super.dispatchTouchEvent(e);
    }

    /** Hiện màn hình nhập mã/vân tay của máy; mở khoá xong thì đóng bảng. */
    private void unlockPhone() {
        KeyguardManager km = (KeyguardManager) getSystemService(KEYGUARD_SERVICE);
        if (km == null || !km.isKeyguardLocked()) { finish(); return; }
        km.requestDismissKeyguard(this, new KeyguardManager.KeyguardDismissCallback() {
            @Override public void onDismissSucceeded() { finish(); }
        });
    }

    private Button chip(String t, Runnable r) {
        Button c = button(t, Color.WHITE, INK, LINE);
        c.setTextSize(14);
        c.setTypeface(Typeface.DEFAULT);
        c.setMinHeight(dp(36));
        c.setMinimumWidth(0);
        c.setPadding(dp(12), 0, dp(12), 0);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(36));
        lp.setMargins(0, 0, dp(8), 0);
        c.setLayoutParams(lp);
        c.setOnClickListener(v -> r.run());
        return c;
    }

    private long amt() { return QuickAdd.digits(etAmt.getText().toString()); }

    private void setAmt(long n) {
        if (n > 9_999_999_999_999L) n = 9_999_999_999_999L;
        etAmt.setText(n > 0 ? QuickAdd.dots(n) : "");
        etAmt.setSelection(etAmt.getText().length());
    }

    private void setType(boolean isThu) {
        thu = isThu;
        bChi.setBackground(box(isThu ? Color.WHITE : RED, isThu ? LINE : 0));
        bChi.setTextColor(isThu ? INK : Color.WHITE);
        bThu.setBackground(box(isThu ? GREEN : Color.WHITE, isThu ? 0 : LINE));
        bThu.setTextColor(isThu ? Color.WHITE : INK);
        refreshCats();
    }

    private void refreshCats() {
        List<String> cats = QuickAdd.categories(this, thu);
        List<String> items = new ArrayList<>(cats);
        items.add(OTHER);
        ArrayAdapter<String> ad = new ArrayAdapter<String>(this, android.R.layout.simple_spinner_item, items) {
            @Override public View getView(int pos, View cv, ViewGroup parent) {
                View v = super.getView(pos, cv, parent);
                if (v instanceof TextView) { ((TextView) v).setTextColor(INK); ((TextView) v).setTextSize(17); }
                return v;
            }
        };
        ad.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        spCat.setAdapter(ad);
        etNew.setVisibility(View.GONE);
    }

    private void msg(int color, String t) {
        tvMsg.setVisibility(View.VISIBLE);
        tvMsg.setTextColor(color);
        tvMsg.setText(t);
    }

    private void save() {
        tvMsg.setTextColor(RED);
        tvMsg.setVisibility(View.VISIBLE);
        long amount = amt();
        if (amount <= 0) { tvMsg.setText("Nhập số tiền trước nhé."); etAmt.requestFocus(); return; }
        String cat = String.valueOf(spCat.getSelectedItem());
        boolean isNew = OTHER.equals(cat);
        if (isNew) {
            cat = etNew.getText().toString().trim();
            if (cat.isEmpty()) { tvMsg.setText("Gõ tên danh mục mới."); etNew.requestFocus(); return; }
        }
        bSave.setEnabled(false);
        tvMsg.setTextColor(MUTE);
        tvMsg.setText("Đang ghi…");
        final String fCat = cat;
        final String note = etNote.getText().toString().trim();
        final Context app = getApplicationContext();
        new Thread(() -> {
            String msg;
            boolean ok;
            try {
                QuickAdd.Result r = QuickAdd.write(app, thu, amount, fCat, note, isNew);
                ok = r.ok;
                msg = r.message;
            } catch (Exception e) {
                ok = false;
                msg = "Không ghi được: " + e.getMessage();
            }
            final boolean fOk = ok;
            final String fMsg = msg;
            QuickNotify.show(app, fMsg);
            runOnUiThread(() -> {
                if (fOk) {
                    InputMethodManager im = (InputMethodManager) getSystemService(INPUT_METHOD_SERVICE);
                    if (im != null && getCurrentFocus() != null) im.hideSoftInputFromWindow(getCurrentFocus().getWindowToken(), 0);
                    if (lockMode) {
                        // Ở màn hình khoá: giữ bảng để ghi tiếp, xoá ô đã nhập
                        setAmt(0);
                        etNote.setText("");
                        if (isNew) refreshCats();
                        msg(GREEN, fMsg);
                        bSave.setEnabled(true);
                    } else finish();
                } else {
                    tvMsg.setTextColor(RED);
                    tvMsg.setText(fMsg);
                    bSave.setEnabled(true);
                }
            });
        }).start();
    }

    /** Máy đang khoá thì không mở app chính (sổ) từ đây. */
    static boolean locked(Context c) {
        KeyguardManager km = (KeyguardManager) c.getSystemService(KEYGUARD_SERVICE);
        return km != null && km.isKeyguardLocked();
    }

    static Intent lockIntent(Context c) {
        return new Intent(c, QuickAddActivity.class).putExtra("lock", true)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_EXCLUDE_FROM_RECENTS | Intent.FLAG_ACTIVITY_NO_ANIMATION);
    }

    static Intent intent(Context c) {
        return new Intent(c, QuickAddActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK | Intent.FLAG_ACTIVITY_EXCLUDE_FROM_RECENTS);
    }
}
