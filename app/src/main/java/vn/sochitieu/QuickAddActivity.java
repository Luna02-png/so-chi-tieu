package vn.sochitieu;

import android.app.Activity;
import android.app.KeyguardManager;
import android.content.Context;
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

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        if (Build.VERSION.SDK_INT >= 27) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        } else {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        }
        getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_VISIBLE | WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        getWindow().setStatusBarColor(BLUE);
        setContentView(build());
        refreshCats();
        etAmt.requestFocus();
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
        v.setPadding(0, dp(14), 0, dp(4));
        return v;
    }

    private EditText input(String hint, int type, float size) {
        EditText e = new EditText(this);
        e.setHint(hint);
        e.setInputType(type);
        e.setTextSize(size);
        e.setTextColor(INK);
        e.setBackground(box(Color.WHITE, LINE));
        e.setPadding(dp(12), dp(10), dp(12), dp(10));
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

    private View build() {
        ScrollView sv = new ScrollView(this);
        sv.setBackgroundColor(0xFFF4F6FC);
        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);
        col.setPadding(dp(18), dp(18), dp(18), dp(24));
        sv.addView(col);

        TextView title = new TextView(this);
        title.setText("Ghi nhanh");
        title.setTextSize(24);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        title.setTextColor(INK);
        col.addView(title);
        TextView sub = new TextView(this);
        String book = Store.get(this, "bookName", "");
        sub.setText((book.isEmpty() ? "" : "Sổ: " + book + " · ") + "không cần mở khoá máy");
        sub.setTextColor(MUTE);
        sub.setTextSize(14);
        col.addView(sub);

        LinearLayout tt = new LinearLayout(this);
        tt.setPadding(0, dp(14), 0, 0);
        bChi = button("− Khoản chi", RED, Color.WHITE, 0);
        bThu = button("+ Khoản thu", Color.WHITE, INK, LINE);
        LinearLayout.LayoutParams half = new LinearLayout.LayoutParams(0, dp(48), 1);
        half.setMargins(0, 0, dp(6), 0);
        tt.addView(bChi, half);
        LinearLayout.LayoutParams half2 = new LinearLayout.LayoutParams(0, dp(48), 1);
        half2.setMargins(dp(6), 0, 0, 0);
        tt.addView(bThu, half2);
        col.addView(tt);
        bChi.setOnClickListener(v -> setType(false));
        bThu.setOnClickListener(v -> setType(true));

        // Ô 1: Danh mục
        col.addView(label("Danh mục"));
        spCat = new Spinner(this);
        spCat.setBackground(box(Color.WHITE, LINE));
        spCat.setPadding(dp(6), dp(6), dp(6), dp(6));
        spCat.setMinimumHeight(dp(52));
        col.addView(spCat, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(56)));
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
        etAmt = input("0", InputType.TYPE_CLASS_NUMBER, 30);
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
        LinearLayout chips = new LinearLayout(this);
        chips.setPadding(0, dp(8), 0, 0);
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
        tvMsg.setPadding(0, dp(10), 0, 0);
        tvMsg.setTextColor(RED);
        col.addView(tvMsg);

        LinearLayout act = new LinearLayout(this);
        act.setPadding(0, dp(12), 0, 0);
        Button bCancel = button("Huỷ", Color.WHITE, INK, LINE);
        bSave = button("Lưu", BLUE, Color.WHITE, 0);
        act.addView(bCancel, half);
        act.addView(bSave, half2);
        col.addView(act);
        bCancel.setOnClickListener(v -> finish());
        bSave.setOnClickListener(v -> save());

        TextView note = new TextView(this);
        note.setText("Bảng này chỉ dùng để thêm khoản, không hiện số liệu của sổ. Sửa danh sách danh mục trong app: Cài đặt → Sổ đang dùng → Danh mục.");
        note.setTextColor(MUTE);
        note.setTextSize(12);
        note.setPadding(0, dp(14), 0, 0);
        col.addView(note);
        return sv;
    }

    private Button chip(String t, Runnable r) {
        Button c = button(t, Color.WHITE, INK, LINE);
        c.setTextSize(14);
        c.setTypeface(Typeface.DEFAULT);
        c.setMinHeight(dp(40));
        c.setMinimumWidth(0);
        c.setPadding(dp(12), 0, dp(12), 0);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(40));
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
        ArrayAdapter<String> ad = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, items);
        ad.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        spCat.setAdapter(ad);
        etNew.setVisibility(View.GONE);
    }

    private void save() {
        tvMsg.setTextColor(RED);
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
                    finish();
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

    static Intent intent(Context c) {
        return new Intent(c, QuickAddActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK | Intent.FLAG_ACTIVITY_EXCLUDE_FROM_RECENTS);
    }
}
