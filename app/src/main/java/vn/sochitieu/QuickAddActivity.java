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
    /** Chọn danh mục "Khác" → hiện ô gõ tên danh mục mới (để trống thì ghi vào "Khác"). */
    static final String OTHER = "Khác";
    private static final int BLUE = 0xFF1240E0, RED = 0xFFC8321F, GREEN = 0xFF127A45, INK = 0xFF0B0D12, MUTE = 0xFF5B6270, LINE = 0xFFD6DCEC;

    private boolean thu = false;
    private Button bChi, bThu, bSave;
    private Spinner spCat, spMeth, spPk;
    private LinearLayout rowPk;                       // #72 "Vào sổ" khi chi Tiết kiệm (có nhiều sổ không kỳ hạn)
    private final List<String> pkIds = new ArrayList<>();
    private final List<String> pkNames = new ArrayList<>();
    // #78 ngày + giờ: pickDay null = hôm nay (tính lúc bấm Lưu), pickMin -1 = lúc bấm Lưu
    private String pickDay = null;
    private int pickMin = -1;
    private TextView tvDay, tvTime, tvTimeX;
    private EditText etNew, etAmt, etNote;
    private TextView btnCatList;
    private TextView tvMsg;
    private boolean formatting = false;
    private int decPos = -1;   // vị trí dấu "." hoặc "," vừa gõ trong ô số tiền
    private String pasted = null;   // chữ vừa dán vào ô số tiền (ấn giữ → Paste)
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
                if (Intent.ACTION_USER_PRESENT.equals(i.getAction())) { android.util.Log.i("SoChiTieuLock", "unlocked -> close"); runAfterUnlock(); finish(); }
                else if (Intent.ACTION_SCREEN_OFF.equals(i.getAction())) afterUnlock = null;   // tắt màn hình → bỏ việc đang chờ mở khoá
                else if (Intent.ACTION_SCREEN_ON.equals(i.getAction()) && lockMode)
                    h.postDelayed(() -> { if (!locked(QuickAddActivity.this)) { android.util.Log.i("SoChiTieuLock", "not locked -> close"); runAfterUnlock(); finish(); } }, 600);
            }
        };
        IntentFilter f = new IntentFilter(Intent.ACTION_USER_PRESENT);
        f.addAction(Intent.ACTION_SCREEN_ON);
        f.addAction(Intent.ACTION_SCREEN_OFF);
        registerReceiver(rx, f);
    }

    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        setIntent(i);
        if (i != null && i.getBooleanExtra("lock", false)) lockMode = true;
    }

    @Override protected void onResume() { super.onResume(); if (tvDay != null) { drawPick(); loadPk(); } shown = true; QuickNotify.ensure(this); NotiListener.onChange = this::refreshNoti; refreshNoti(); android.util.Log.i("SoChiTieuLock", "panel resumed lock=" + lockMode); }
    @Override protected void onPause() { super.onPause(); shown = false; QuickNotify.ensure(this); if (NotiListener.onChange != null) NotiListener.onChange = null; }

    @Override
    protected void onDestroy() {
        shown = false;
        QuickNotify.ensure(this);   // HyperOS gỡ thông báo sau khi chạm vào → đóng bảng thì ghim lại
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

    private LinearLayout notiList;
    private ScrollView notiScroll;
    private TextView notiEmpty;

    private View build() {
        LinearLayout page = new LinearLayout(this);
        page.setOrientation(LinearLayout.VERTICAL);
        page.setBackgroundColor(0x8C000000); // lớp tối trên hình nền
        page.setPadding(dp(12), dp(10), dp(12), dp(8));

        // Khung thu chi (nửa trên màn hình)
        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);
        col.setPadding(dp(12), dp(12), dp(12), dp(12));
        GradientDrawable card = new GradientDrawable();
        card.setCornerRadius(dp(18));
        card.setColor(0xFFF4F6FC);
        col.setBackground(card);
        col.setElevation(dp(6));
        page.addView(col, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        cardView = col;

        LinearLayout tt = new LinearLayout(this);
        bChi = button("− Khoản chi", RED, Color.WHITE, 0);
        bThu = button("+ Khoản thu", Color.WHITE, INK, LINE);
        LinearLayout.LayoutParams half = new LinearLayout.LayoutParams(0, dp(46), 1);
        half.setMargins(0, 0, dp(6), 0);
        tt.addView(bChi, half);
        LinearLayout.LayoutParams half2 = new LinearLayout.LayoutParams(0, dp(46), 1);
        half2.setMargins(dp(6), 0, 0, 0);
        tt.addView(bThu, half2);
        // Biểu tượng app: chạm → nhập mật khẩu/vân tay → mở thẳng app Sổ chi tiêu
        android.widget.ImageButton openApp = new android.widget.ImageButton(this);
        openApp.setImageResource(R.mipmap.ic_launcher);
        openApp.setScaleType(android.widget.ImageView.ScaleType.FIT_CENTER);
        openApp.setPadding(dp(4), dp(4), dp(4), dp(4));
        openApp.setBackground(box(Color.WHITE, LINE));
        openApp.setContentDescription("Mở app Sổ chi tiêu");
        LinearLayout.LayoutParams lpo = new LinearLayout.LayoutParams(dp(46), dp(46));
        lpo.setMargins(dp(10), 0, 0, 0);
        tt.addView(openApp, lpo);
        openApp.setOnClickListener(v -> unlockThen(() -> startActivity(new Intent(this, MainActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP))));
        col.addView(tt);
        bChi.setOnClickListener(v -> setType(false));
        bThu.setOnClickListener(v -> setType(true));

        // Ô 1: Danh mục
        spCat = new Spinner(this);
        spCat.setContentDescription("Danh mục");
        spCat.setBackground(box(Color.WHITE, LINE));
        spCat.setPadding(dp(6), dp(4), dp(6), dp(4));
        // Danh mục + Phương thức trên cùng một hàng (giữ khung gọn ở nửa trên)
        LinearLayout rowCM = new LinearLayout(this);
        LinearLayout.LayoutParams lpRow = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(48));
        lpRow.setMargins(0, dp(8), 0, 0);
        col.addView(rowCM, lpRow);
        // Ô danh mục: bình thường là danh sách; chọn "Khác" thì CHÍNH ô này đổi thành ô gõ tên danh mục mới (bắt buộc gõ),
        // nút ▾ bên cạnh để quay lại chọn trong danh sách
        LinearLayout catBox = new LinearLayout(this);
        catBox.setGravity(Gravity.CENTER_VERTICAL);
        rowCM.addView(catBox, new LinearLayout.LayoutParams(0, dp(48), 1.25f));
        catBox.addView(spCat, new LinearLayout.LayoutParams(0, dp(48), 1f));
        etNew = input("Gõ danh mục mới", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES, 16);
        etNew.setSingleLine(true);
        etNew.setContentDescription("Gõ tên danh mục mới");
        etNew.addTextChangedListener(new TextWatcher() {   // #78 gõ "Tiết kiệm" ở ô Khác → hiện ô "Vào sổ"
            @Override public void beforeTextChanged(CharSequence x, int a, int b, int c) { }
            @Override public void onTextChanged(CharSequence x, int a, int b, int c) { }
            @Override public void afterTextChanged(Editable x) { showPk(); }
        });
        etNew.setVisibility(View.GONE);
        catBox.addView(etNew, new LinearLayout.LayoutParams(0, dp(48), 1f));
        btnCatList = new TextView(this);
        btnCatList.setText("▾");
        btnCatList.setTextSize(22);
        btnCatList.setTextColor(INK);
        btnCatList.setGravity(Gravity.CENTER);
        btnCatList.setBackground(box(Color.WHITE, LINE));
        btnCatList.setContentDescription("Chọn danh mục có sẵn");
        btnCatList.setVisibility(View.GONE);
        LinearLayout.LayoutParams lpL = new LinearLayout.LayoutParams(dp(40), dp(48));
        lpL.setMargins(dp(4), 0, 0, 0);
        catBox.addView(btnCatList, lpL);
        btnCatList.setOnClickListener(v -> {
            showCatInput(false);
            spCat.setSelection(0);
            spCat.post(spCat::performClick);   // mở luôn danh sách để chọn
        });
        spMeth = new Spinner(this);
        spMeth.setBackground(box(Color.WHITE, LINE));
        spMeth.setPadding(dp(6), dp(4), dp(6), dp(4));
        spMeth.setContentDescription("Phương thức");
        LinearLayout.LayoutParams lpM = new LinearLayout.LayoutParams(0, dp(48), 1f);
        lpM.setMargins(dp(8), 0, 0, 0);
        rowCM.addView(spMeth, lpM);
        List<String> ms = QuickAdd.methods(this);
        spMeth.setAdapter(darkAdapter(ms));
        int mi = ms.indexOf(Store.get(this, "method", "Tiền mặt"));
        if (mi >= 0) spMeth.setSelection(mi);
        // #72 hàng "Vào sổ": chi danh mục Tiết kiệm mà sổ có nhiều sổ tiết kiệm không kỳ hạn → chọn sổ nhận tiền
        rowPk = new LinearLayout(this);
        rowPk.setGravity(Gravity.CENTER_VERTICAL);
        rowPk.setVisibility(View.GONE);
        LinearLayout.LayoutParams lpPk = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(48));
        lpPk.setMargins(0, dp(8), 0, 0);
        col.addView(rowPk, lpPk);
        TextView tvPk = new TextView(this);
        tvPk.setText("Vào sổ");
        tvPk.setTextColor(INK);
        tvPk.setTextSize(15);
        rowPk.addView(tvPk, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        spPk = new Spinner(this);
        spPk.setBackground(box(Color.WHITE, LINE));
        spPk.setPadding(dp(6), dp(4), dp(6), dp(4));
        spPk.setContentDescription("Vào sổ tiết kiệm");
        LinearLayout.LayoutParams lpPs = new LinearLayout.LayoutParams(0, dp(48), 1f);
        lpPs.setMargins(dp(8), 0, 0, 0);
        rowPk.addView(spPk, lpPs);
        loadPk();
        spCat.setOnItemSelectedListener(new AdapterView.OnItemSelectedListener() {
            @Override public void onItemSelected(AdapterView<?> p, View v, int pos, long id) {
                boolean other = OTHER.equals(p.getItemAtPosition(pos));
                showCatInput(other);
                if (other) focusCatInput();
                showPk();
            }
            @Override public void onNothingSelected(AdapterView<?> p) { }
        });

        // Ô 2: Số tiền
        etAmt = input("Số tiền (đồng)", InputType.TYPE_CLASS_NUMBER | InputType.TYPE_NUMBER_FLAG_DECIMAL, 24);
        // nhận cả "." và "," (bàn phím máy tiếng Anh có "."): cả hai đều thành dấu thập phân ","
        etAmt.setKeyListener(android.text.method.DigitsKeyListener.getInstance("0123456789.,"));
        etAmt.setRawInputType(InputType.TYPE_CLASS_NUMBER | InputType.TYPE_NUMBER_FLAG_DECIMAL);
        etAmt.setTypeface(Typeface.DEFAULT_BOLD);
        LinearLayout.LayoutParams lpAmt = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lpAmt.setMargins(0, dp(8), 0, 0);
        col.addView(etAmt, lpAmt);
        etAmt.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int a, int c, int d) { }
            @Override public void onTextChanged(CharSequence s, int start, int before, int count) {
                decPos = -1;
                if (!formatting && count > 1) pasted = s.subSequence(start, start + count).toString();
                if (!formatting && before == 0 && count == 1 && start < s.length() && (s.charAt(start) == '.' || s.charAt(start) == ',')) decPos = start;
            }
            @Override public void afterTextChanged(Editable s) {
                if (formatting) return;
                // dán số từ nơi khác (tin nhắn ngân hàng, Zalo…): hiểu 45,000 · 1.234,5 · 45k · 1tr2 · "GD: -150,000VND" → thay cả ô bằng số đó
                if (pasted != null) {
                    double pv = QuickAdd.pasteAmt(pasted);
                    pasted = null;
                    if (pv > 0) { setAmt(pv); return; }
                }
                formatting = true;
                String v = s.toString();
                // vừa gõ "." hoặc "," = dấu thập phân; đã có phần lẻ thì bỏ dấu gõ thêm
                if (decPos >= 0 && decPos < v.length()) {
                    String rest = v.substring(0, decPos) + v.substring(decPos + 1);
                    v = rest.indexOf(',') >= 0 ? rest : v.substring(0, decPos) + "," + v.substring(decPos + 1);
                }
                String f = QuickAdd.amtText(v);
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
        chips.addView(chip("Dán", this::pasteAmtFromClipboard));
        hs.addView(chips);
        col.addView(hs);

        etNote = input("Ghi chú (không bắt buộc)", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES, 16);
        LinearLayout.LayoutParams lpNote = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lpNote.setMargins(0, dp(8), 0, 0);
        col.addView(etNote, lpNote);

        // #78 Ngày + giờ (giống ô Ngày, ô Giờ ở Ghi chép): mặc định hôm nay, lúc bấm Lưu; chạm để chọn
        LinearLayout rowDt = new LinearLayout(this);
        rowDt.setGravity(Gravity.CENTER_VERTICAL);
        LinearLayout.LayoutParams lpDt = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(44));
        lpDt.setMargins(0, dp(8), 0, 0);
        col.addView(rowDt, lpDt);
        tvDay = pickBox("Chọn ngày");
        rowDt.addView(tvDay, new LinearLayout.LayoutParams(0, dp(44), 1f));
        tvTime = pickBox("Chọn giờ");
        LinearLayout.LayoutParams lpT = new LinearLayout.LayoutParams(0, dp(44), 1f);
        lpT.setMargins(dp(8), 0, 0, 0);
        rowDt.addView(tvTime, lpT);
        tvTimeX = pickBox("Bỏ giờ đã chọn");
        tvTimeX.setText("✕");
        tvTimeX.setVisibility(View.GONE);
        LinearLayout.LayoutParams lpX = new LinearLayout.LayoutParams(dp(40), dp(44));
        lpX.setMargins(dp(6), 0, 0, 0);
        rowDt.addView(tvTimeX, lpX);
        tvDay.setOnClickListener(v -> pickDate());
        tvTime.setOnClickListener(v -> pickTime());
        tvTimeX.setOnClickListener(v -> { pickMin = -1; drawPick(); });
        drawPick();

        tvMsg = new TextView(this);
        tvMsg.setTextSize(14);
        tvMsg.setPadding(0, dp(8), 0, 0);
        tvMsg.setTextColor(RED);
        tvMsg.setVisibility(View.GONE);
        col.addView(tvMsg);

        LinearLayout act = new LinearLayout(this);
        act.setPadding(0, dp(8), 0, 0);
        Button bCancel = button("Huỷ", Color.WHITE, INK, LINE);
        bSave = button("Lưu", BLUE, Color.WHITE, 0);
        act.addView(bCancel, new LinearLayout.LayoutParams(half));
        act.addView(bSave, new LinearLayout.LayoutParams(half2));
        col.addView(act);
        bCancel.setOnClickListener(v -> finish());
        bSave.setOnClickListener(v -> save());

        // Ngày giờ: ngay dưới khung (giữa màn hình), chạy theo thời gian thực
        TextClock time = new TextClock(this);
        time.setFormat24Hour("HH:mm");
        time.setFormat12Hour("HH:mm");
        time.setTextColor(Color.WHITE);
        time.setTextSize(40);
        time.setGravity(Gravity.CENTER_HORIZONTAL);
        time.setShadowLayer(dp(3), 0, dp(1), 0x99000000);
        time.setPadding(0, dp(6), 0, 0);
        page.addView(time, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        dateTv = white(viDate(), 15, false);
        page.addView(dateTv, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        time.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int a, int c, int d) { }
            @Override public void onTextChanged(CharSequence s, int a, int c, int d) { }
            @Override public void afterTextChanged(Editable e) { if (dateTv != null) dateTv.setText(viDate()); }
        });

        // Nửa dưới: thông báo của máy (lướt để xem, vuốt ngang để bỏ, chạm để mở)
        notiScroll = new ScrollView(this);
        notiScroll.setVerticalScrollBarEnabled(false);
        notiList = new LinearLayout(this);
        notiList.setOrientation(LinearLayout.VERTICAL);
        notiList.setPadding(0, dp(8), 0, dp(8));
        notiScroll.addView(notiList);
        LinearLayout.LayoutParams lpN = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f);
        page.addView(notiScroll, lpN);
        notiEmpty = white("", 13, false);
        notiEmpty.setAlpha(0.75f);
        return page;
    }

    private View cardView;

    private void refreshNoti() {
        if (notiList == null) return;
        notiList.removeAllViews();
        if (!NotiListener.enabled(this)) {   // chưa cấp quyền: nói rõ cần bật ở đâu
            notiList.addView(notiHint("Thông báo chưa hiện ở đây vì chưa bật quyền \"Truy cập thông báo\".\nMở app › Cài đặt › Ghi nhanh › bấm Bật. Bị chặn thì: App info › ⋮ › Allow restricted settings."));
            return;
        }
        NotiListener.rebindIfNeeded(this);
        int mode = NotiListener.lockMode(this);
        if (mode == 0) { notiList.addView(notiHint("Máy đang tắt hiển thị thông báo trên màn hình khoá (cài đặt của máy).")); return; }
        android.content.pm.PackageManager pm = getPackageManager();
        for (android.service.notification.StatusBarNotification sbn : NotiListener.list(this)) {
            android.app.Notification n = sbn.getNotification();
            boolean hide = mode == 1 && n.visibility != android.app.Notification.VISIBILITY_PUBLIC;
            android.app.Notification shown = hide && n.publicVersion != null ? n.publicVersion : n;
            CharSequence title = NotiListener.title(shown);
            CharSequence text = NotiListener.text(shown);
            String app = sbn.getPackageName();
            android.graphics.drawable.Drawable icon = null;
            try {
                android.content.pm.ApplicationInfo ai = pm.getApplicationInfo(app, 0);
                app = String.valueOf(pm.getApplicationLabel(ai));
                icon = pm.getApplicationIcon(ai);
            } catch (Exception ignored) {}
            if (hide && n.publicVersion == null) { title = app; text = "Nội dung bị ẩn"; }
            notiList.addView(notiRow(sbn, icon, app, title, text));
        }
    }

    private View notiHint(String t) {
        TextView v = white(t, 13, false);
        v.setAlpha(0.85f);
        v.setPadding(dp(16), dp(10), dp(16), dp(10));
        v.setContentDescription("notiHint");
        return v;
    }

    private View notiRow(android.service.notification.StatusBarNotification sbn, android.graphics.drawable.Drawable icon, String app, CharSequence title, CharSequence text) {
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setPadding(dp(12), dp(10), dp(12), dp(10));
        GradientDrawable bg = new GradientDrawable();
        bg.setCornerRadius(dp(16));
        bg.setColor(0xE6FFFFFF);
        row.setBackground(bg);
        android.widget.ImageView iv = new android.widget.ImageView(this);
        if (icon != null) iv.setImageDrawable(icon);
        LinearLayout.LayoutParams lpi = new LinearLayout.LayoutParams(dp(30), dp(30));
        lpi.setMargins(0, dp(2), dp(10), 0);
        row.addView(iv, lpi);
        LinearLayout tx = new LinearLayout(this);
        tx.setOrientation(LinearLayout.VERTICAL);
        TextView head = new TextView(this);
        head.setText(app + " · " + new java.text.SimpleDateFormat("HH:mm", java.util.Locale.US).format(new java.util.Date(sbn.getPostTime())));
        head.setTextColor(MUTE);
        head.setTextSize(12);
        tx.addView(head);
        if (title != null && title.length() > 0) {
            TextView tv = new TextView(this);
            tv.setText(title);
            tv.setTextColor(INK);
            tv.setTextSize(15);
            tv.setTypeface(Typeface.DEFAULT_BOLD);
            tv.setMaxLines(1);
            tv.setEllipsize(android.text.TextUtils.TruncateAt.END);
            tx.addView(tv);
        }
        if (text != null && text.length() > 0) {
            TextView tv = new TextView(this);
            tv.setText(text);
            tv.setTextColor(INK);
            tv.setTextSize(14);
            tv.setMaxLines(3);
            tv.setEllipsize(android.text.TextUtils.TruncateAt.END);
            tx.addView(tv);
        }
        row.addView(tx, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        LinearLayout.LayoutParams lpr = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lpr.setMargins(0, 0, 0, dp(8));
        row.setLayoutParams(lpr);
        final boolean clearable = sbn.isClearable();
        final String key = sbn.getKey();
        row.setOnTouchListener(new View.OnTouchListener() {
            float x0, y0; boolean horiz;
            @Override public boolean onTouch(View v, android.view.MotionEvent e) {
                switch (e.getActionMasked()) {
                    case android.view.MotionEvent.ACTION_DOWN: x0 = e.getRawX(); y0 = e.getRawY(); horiz = false; return true;
                    case android.view.MotionEvent.ACTION_MOVE: {
                        float dx = e.getRawX() - x0, dy = e.getRawY() - y0;
                        if (!horiz && Math.abs(dx) > dp(16) && Math.abs(dx) > Math.abs(dy) * 1.5f) { horiz = true; v.getParent().requestDisallowInterceptTouchEvent(true); }
                        if (horiz && clearable) { v.setTranslationX(dx); v.setAlpha(1f - Math.min(0.8f, Math.abs(dx) / v.getWidth())); }
                        return true;
                    }
                    case android.view.MotionEvent.ACTION_UP: {
                        float dx = e.getRawX() - x0, dy = e.getRawY() - y0;
                        if (horiz) {
                            if (clearable && Math.abs(dx) > v.getWidth() * 0.35f) {
                                v.animate().translationX(Math.signum(dx) * v.getWidth()).alpha(0f).setDuration(150).withEndAction(() -> NotiListener.dismiss(key)).start();
                            } else v.animate().translationX(0).alpha(1f).setDuration(150).start();
                        } else if (Math.abs(dx) < dp(10) && Math.abs(dy) < dp(10)) {
                            // chạm: mở khoá máy rồi mở luôn app của thông báo (đúng cuộc trò chuyện/email nếu app có gửi kèm)
                            android.util.Log.i("SoChiTieuLock", "tap notification " + sbn.getPackageName());
                            final Context ctx = getApplicationContext();
                            unlockThen(() -> openNotification(ctx, sbn));
                        }
                        return true;
                    }
                    case android.view.MotionEvent.ACTION_CANCEL: v.animate().translationX(0).alpha(1f).setDuration(150).start(); return true;
                }
                return false;
            }
        });
        return row;
    }

    // Vuốt lên ở bất kỳ đâu → hiện ô mật khẩu / vân tay của máy (dễ thao tác khi đang đi đường)
    private float downX, downY;
    private long downT;
    private boolean swiped, inNoti;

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
            // Vuốt lên ở vùng thông báo cũng mở khoá. Danh sách thông báo còn cuộn được (nhiều thông báo) thì phân biệt:
            // kéo ngắn/chậm = cuộn xem thông báo; vuốt dài và nhanh (≥ 250 dp, ≥ 0,8 dp/ms) = mở khoá.
            inNoti = false;
            if (notiScroll != null && notiList != null && notiList.getChildCount() > 0 && notiScroll.canScrollVertically(1)) {
                int[] p = new int[2]; notiScroll.getLocationOnScreen(p);
                inNoti = downY >= p[1] && downY <= p[1] + notiScroll.getHeight();
            }
            android.util.Log.i("SoChiTieuLock", "down scrollableNoti=" + inNoti);
        } else if ((a == android.view.MotionEvent.ACTION_MOVE || a == android.view.MotionEvent.ACTION_UP) && !swiped && !imeVisible()) {
            float dy = downY - e.getRawY(), dx = Math.abs(e.getRawX() - downX);
            long dt = Math.max(1, e.getEventTime() - downT);
            // vuốt nhanh lên (≥ 0,4 dp/ms, đủ 120 dp) mới tính là mở khoá; kéo chậm vẫn là cuộn bình thường
            float minDy = inNoti ? dp(250) : dp(120), minV = inNoti ? dp(200) / 250f : dp(100) / 250f;
            if (dy > minDy && dx < dy * 0.6f && dy / dt >= minV && dt < 1500) {
                swiped = true;
                android.view.MotionEvent c = android.view.MotionEvent.obtain(e);
                c.setAction(android.view.MotionEvent.ACTION_CANCEL);
                super.dispatchTouchEvent(c);
                c.recycle();
                android.util.Log.i("SoChiTieuLock", "swipe up -> unlock (noti=" + inNoti + ")");
                unlockPhone();
                return true;
            }
        }
        if (swiped) return true;
        return super.dispatchTouchEvent(e);
    }

    /** Hiện màn hình nhập mã/vân tay của máy; mở khoá xong thì đóng bảng. */
    private void unlockPhone() { unlockThen(null); }

    /** Việc chờ làm ngay khi mở khoá xong (mở app, mở thông báo). Chạy đúng 1 lần, dù tín hiệu "đã mở khoá"
     *  đến từ hộp mở khoá (onDismissSucceeded) hay từ USER_PRESENT (có máy báo USER_PRESENT trước và đóng bảng). */
    private Runnable afterUnlock;

    private void runAfterUnlock() {
        Runnable r = afterUnlock;
        afterUnlock = null;
        if (r != null) try { r.run(); } catch (Exception e) { android.util.Log.w("SoChiTieuLock", "after unlock: " + e); }
    }

    private void unlockThen(Runnable after) {
        afterUnlock = after;
        KeyguardManager km0 = (KeyguardManager) getSystemService(KEYGUARD_SERVICE);
        if (km0 == null || !km0.isKeyguardLocked()) { runAfterUnlock(); finish(); return; }
        km0.requestDismissKeyguard(this, new KeyguardManager.KeyguardDismissCallback() {
            @Override public void onDismissSucceeded() { runAfterUnlock(); finish(); }
        });
    }

    /** Mở app của thông báo như khi chạm trong thanh thông báo của máy:
     *  gửi contentIntent của thông báo (Android 14+ phải cho phép rõ ràng thì app kia mới được mở từ đây),
     *  thông báo không có / hết hạn contentIntent → mở app đó từ biểu tượng; thông báo tự xoá khi chạm thì xoá. */
    static void openNotification(Context app, android.service.notification.StatusBarNotification sbn) {
        android.app.Notification n = sbn.getNotification();
        boolean ok = false;
        if (n.contentIntent != null) try {
            Bundle opts = null;
            if (Build.VERSION.SDK_INT >= 34) {
                android.app.ActivityOptions o = android.app.ActivityOptions.makeBasic();
                // 1 = MODE_BACKGROUND_ACTIVITY_START_ALLOWED (Android 14–15); 3 = ALLOW_ALWAYS (Android 16+)
                o.setPendingIntentBackgroundActivityStartMode(Build.VERSION.SDK_INT >= 36 ? 3 : 1);
                opts = o.toBundle();
            }
            n.contentIntent.send(app, 0, null, null, null, null, opts);
            ok = true;
        } catch (Exception e) { android.util.Log.w("SoChiTieuLock", "contentIntent: " + e); }
        if (!ok) {
            Intent li = app.getPackageManager().getLaunchIntentForPackage(sbn.getPackageName());
            if (li != null) {
                li.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED);
                try { app.startActivity(li); ok = true; } catch (Exception e) { android.util.Log.w("SoChiTieuLock", "launch app: " + e); }
            }
        }
        if ((n.flags & android.app.Notification.FLAG_AUTO_CANCEL) != 0) NotiListener.dismiss(sbn.getKey());
        android.util.Log.i("SoChiTieuLock", "open notification " + sbn.getPackageName() + " ok=" + ok + " intent=" + (n.contentIntent != null));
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

    private double amt() { return QuickAdd.parseAmt(etAmt.getText().toString()); }

    /** Nút "Dán": lấy số tiền trong chỗ vừa sao chép (tin nhắn ngân hàng, Zalo, Excel…). */
    private void pasteAmtFromClipboard() {
        String t = "";
        try {
            android.content.ClipboardManager cm = (android.content.ClipboardManager) getSystemService(CLIPBOARD_SERVICE);
            android.content.ClipData cd = cm == null ? null : cm.getPrimaryClip();
            if (cd != null && cd.getItemCount() > 0) { CharSequence x = cd.getItemAt(0).coerceToText(this); if (x != null) t = x.toString(); }
        } catch (Exception ignored) { }
        double v = QuickAdd.pasteAmt(t);
        if (v > 0) { setAmt(v); tvMsg.setTextColor(MUTE); tvMsg.setText("Đã dán " + QuickAdd.money(v) + " ₫"); }
        else { tvMsg.setTextColor(MUTE); tvMsg.setText(t.isEmpty() ? "Chưa có gì được sao chép" : "Chỗ vừa sao chép không có số tiền"); }
    }

    private void setAmt(double n) {
        if (n > 9_999_999_999_999d) n = 9_999_999_999_999d;
        boolean was = formatting;
        formatting = true;   // tự đặt số: không coi là gõ/dán
        etAmt.setText(n > 0 ? QuickAdd.money(n) : "");
        etAmt.setSelection(etAmt.getText().length());
        formatting = was;
    }

    private void setType(boolean isThu) {
        thu = isThu;
        bChi.setBackground(box(isThu ? Color.WHITE : RED, isThu ? LINE : 0));
        bChi.setTextColor(isThu ? INK : Color.WHITE);
        bThu.setBackground(box(isThu ? GREEN : Color.WHITE, isThu ? 0 : LINE));
        bThu.setTextColor(isThu ? Color.WHITE : INK);
        refreshCats();
        showPk();
    }

    /** Hàng "Vào sổ" (#72): danh mục Tiết kiệm + đã có Số dư (app gửi xuống danh sách sổ nhận tiền).
     *  Từ #78: cả Khoản thu "Tiết kiệm" (#77: tiền vào thẳng sổ) và cả khi mới có 1 sổ (giống ô "Vào sổ tiết kiệm" ở Ghi chép, #66). */
    private void showPk() {
        if (rowPk == null || spCat == null) return;
        Object c = spCat.getSelectedItem();
        String cs = c == null ? "" : String.valueOf(c);
        if (OTHER.equals(cs) && etNew != null) cs = etNew.getText().toString();   // "Khác" → gõ "Tiết kiệm"
        boolean on = pkIds.size() >= 1 && BankSms.plain(cs).contains("tiet kiem");
        rowPk.setVisibility(on ? View.VISIBLE : View.GONE);
    }

    /** Danh sách sổ tiết kiệm nhận tiền (app lưu ở "pockets" mỗi khi số dư đổi); giữ sổ đang chọn. */
    private void loadPk() {
        if (spPk == null) return;
        String cur = spPk.getSelectedItemPosition() >= 0 && spPk.getSelectedItemPosition() < pkIds.size() ? pkIds.get(spPk.getSelectedItemPosition()) : null;
        List<String> ids = new ArrayList<>(), names = new ArrayList<>();
        try {
            org.json.JSONArray pa = new org.json.JSONArray(Store.get(this, "pockets", "[]"));
            for (int i = 0; i < pa.length(); i++) {
                org.json.JSONObject o = pa.optJSONObject(i);
                if (o == null) continue;
                ids.add(o.optString("id"));
                names.add(o.optString("name"));
            }
        } catch (Exception ignored) { }
        if (ids.equals(pkIds) && names.equals(pkNames) && spPk.getAdapter() != null) { showPk(); return; }
        pkIds.clear(); pkIds.addAll(ids);
        pkNames.clear(); pkNames.addAll(names);
        spPk.setAdapter(darkAdapter(new ArrayList<>(pkNames)));
        int i = cur == null ? -1 : pkIds.indexOf(cur);
        if (i >= 0) spPk.setSelection(i, false);
        showPk();
    }

    /** Ô chọn ngày / giờ: cùng kiểu ô trắng viền như ô Danh mục. */
    private TextView pickBox(String desc) {
        TextView v = new TextView(this);
        v.setTextColor(INK);
        v.setTextSize(15);
        v.setGravity(Gravity.CENTER);
        v.setSingleLine(true);
        v.setEllipsize(android.text.TextUtils.TruncateAt.END);
        v.setPadding(dp(8), 0, dp(8), 0);
        v.setBackground(box(Color.WHITE, LINE));
        v.setContentDescription(desc);
        return v;
    }

    private void drawPick() {
        if (tvDay == null) return;
        java.util.TimeZone tz = java.util.TimeZone.getDefault();
        long now = System.currentTimeMillis();
        if (pickDay != null && pickDay.equals(PickTime.dayOf(now, tz))) pickDay = null;   // chọn đúng hôm nay = như mặc định
        tvDay.setText(PickTime.dayLabel(pickDay, now, tz));
        tvDay.setTypeface(pickDay != null ? Typeface.DEFAULT_BOLD : Typeface.DEFAULT);
        tvTime.setText(PickTime.timeLabel(pickMin));
        tvTime.setTypeface(pickMin >= 0 ? Typeface.DEFAULT_BOLD : Typeface.DEFAULT);
        tvTime.setTextColor(pickMin >= 0 ? INK : MUTE);
        tvTimeX.setVisibility(pickMin >= 0 ? View.VISIBLE : View.GONE);
        if (pickMin >= 0 && PickTime.future(pickDay, pickMin, now, tz)) msg(MUTE, "Lưu ý: giờ đã chọn chưa tới.");
        else if (tvMsg != null && "Lưu ý: giờ đã chọn chưa tới.".contentEquals(tvMsg.getText())) tvMsg.setVisibility(View.GONE);
    }

    private void pickDate() {
        java.util.Calendar c = java.util.Calendar.getInstance();
        if (pickDay != null) {
            c.set(Integer.parseInt(pickDay.substring(0, 4)), Integer.parseInt(pickDay.substring(5, 7)) - 1, Integer.parseInt(pickDay.substring(8, 10)));
        }
        android.app.DatePickerDialog d = new android.app.DatePickerDialog(this, (v, y, m, dd) -> {
            pickDay = String.format(java.util.Locale.US, "%04d-%02d-%02d", y, m + 1, dd);
            drawPick();
        }, c.get(java.util.Calendar.YEAR), c.get(java.util.Calendar.MONTH), c.get(java.util.Calendar.DAY_OF_MONTH));
        d.getDatePicker().setMaxDate(System.currentTimeMillis());   // không ghi trước cho ngày chưa tới
        d.show();
    }

    private void pickTime() {
        java.util.Calendar c = java.util.Calendar.getInstance();
        int h = pickMin >= 0 ? pickMin / 60 : c.get(java.util.Calendar.HOUR_OF_DAY), mi = pickMin >= 0 ? pickMin % 60 : c.get(java.util.Calendar.MINUTE);
        new android.app.TimePickerDialog(this, (v, hh, mm) -> { pickMin = hh * 60 + mm; drawPick(); }, h, mi, true).show();
    }

    private ArrayAdapter<String> darkAdapter(List<String> items) {
        ArrayAdapter<String> ad = new ArrayAdapter<String>(this, android.R.layout.simple_spinner_item, items) {
            @Override public View getView(int pos, View cv, ViewGroup parent) {
                View v = super.getView(pos, cv, parent);
                if (v instanceof TextView) { ((TextView) v).setTextColor(INK); ((TextView) v).setTextSize(16); ((TextView) v).setSingleLine(true); ((TextView) v).setEllipsize(android.text.TextUtils.TruncateAt.END); }
                return v;
            }
        };
        ad.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        return ad;
    }

    private void refreshCats() { refreshCats(null); }

    /** Nạp lại danh sách danh mục; select = danh mục muốn chọn sẵn (VD: danh mục vừa thêm). */
    private void refreshCats(String select) {
        List<String> cats = QuickAdd.categories(this, thu);
        spCat.setAdapter(darkAdapter(new ArrayList<>(cats)));
        int i = select == null ? -1 : cats.indexOf(select);
        if (i >= 0) spCat.setSelection(i, false);
        showCatInput(false);
    }

    /** true: ô danh mục thành ô gõ tên mới (ẩn danh sách, hiện nút ▾); false: trở lại danh sách. */
    private void showCatInput(boolean on) {
        spCat.setVisibility(on ? View.GONE : View.VISIBLE);
        etNew.setVisibility(on ? View.VISIBLE : View.GONE);
        btnCatList.setVisibility(on ? View.VISIBLE : View.GONE);
    }

    private void focusCatInput() {
        etNew.requestFocus();
        InputMethodManager im = (InputMethodManager) getSystemService(INPUT_METHOD_SERVICE);
        if (im != null) etNew.post(() -> im.showSoftInput(etNew, InputMethodManager.SHOW_IMPLICIT));
    }

    private void msg(int color, String t) {
        tvMsg.setVisibility(View.VISIBLE);
        tvMsg.setTextColor(color);
        tvMsg.setText(t);
    }

    private void save() {
        tvMsg.setTextColor(RED);
        tvMsg.setVisibility(View.VISIBLE);
        double amount = amt();
        if (amount <= 0) { tvMsg.setText("Nhập số tiền trước nhé."); etAmt.requestFocus(); return; }
        String cat = String.valueOf(spCat.getSelectedItem());
        boolean isNew0 = false;
        if (OTHER.equals(cat)) {
            // "Khác" phải gõ rõ là khác gì: gõ tên mới → thêm danh mục vào sổ; trùng tên có sẵn (không phân biệt hoa thường) → dùng cái có sẵn
            String nm = QuickAdd.normCat(etNew.getText().toString());
            if (nm.isEmpty() || nm.equalsIgnoreCase(OTHER)) {
                tvMsg.setText("Gõ tên danh mục cụ thể (VD: Tiết kiệm) rồi bấm Lưu.");
                focusCatInput();
                return;
            }
            String hit = null;
            for (String x : QuickAdd.categories(this, thu)) if (x.equalsIgnoreCase(nm)) { hit = x; break; }
            if (hit != null) cat = hit; else { cat = nm; isNew0 = true; }
        }
        final boolean isNew = isNew0;
        bSave.setEnabled(false);
        tvMsg.setTextColor(MUTE);
        tvMsg.setText("Đang ghi…");
        final String fCat = cat;
        final String note = etNote.getText().toString().trim();
        final String fMeth = spMeth != null && spMeth.getSelectedItem() != null ? String.valueOf(spMeth.getSelectedItem()) : null;
        final String fPk = rowPk != null && rowPk.getVisibility() == View.VISIBLE && spPk.getSelectedItemPosition() >= 0 && spPk.getSelectedItemPosition() < pkIds.size()
                ? pkIds.get(spPk.getSelectedItemPosition()) : null;
        // #78 ngày + giờ đã chọn (không chọn = hôm nay, lúc bấm Lưu)
        final long nowMs = System.currentTimeMillis();
        final java.util.TimeZone tz = java.util.TimeZone.getDefault();
        final String[] w0 = PickTime.when(pickDay, pickMin, nowMs, tz);
        final String[] fWhen = pickDay == null && pickMin < 0 ? null : new String[]{w0[0], w0[1], w0[2], PickTime.note(pickDay, pickMin, nowMs, tz)};
        final Context app = getApplicationContext();
        new Thread(() -> {
            String msg;
            boolean ok;
            try {
                QuickAdd.Result r = QuickAdd.write(app, thu, amount, fCat, note, isNew, fMeth, fPk, fWhen);
                ok = r.ok;
                msg = r.message;
            } catch (Exception e) {
                ok = false;
                msg = "Không ghi được: " + e.getMessage();
            }
            final boolean fOk = ok;
            final String fMsg = msg;
            QuickNotify.ensure(app);   // ghi xong vẫn giữ thông báo ghim (chỉ "Sổ chi tiêu · Chạm để ghi nhanh", không số tiền)
            runOnUiThread(() -> {
                if (fOk) {
                    InputMethodManager im = (InputMethodManager) getSystemService(INPUT_METHOD_SERVICE);
                    if (im != null && getCurrentFocus() != null) im.hideSoftInputFromWindow(getCurrentFocus().getWindowToken(), 0);
                    if (lockMode) {
                        // Ở màn hình khoá: giữ bảng để ghi tiếp, xoá ô đã nhập
                        setAmt(0);
                        etNote.setText("");
                        etNew.setText("");
                        if (etNew.getVisibility() == View.VISIBLE) refreshCats(fCat);   // chọn sẵn danh mục vừa gõ
                        pickDay = null; pickMin = -1; drawPick();   // #78 khoản sau lại mặc định hôm nay, lúc bấm Lưu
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
