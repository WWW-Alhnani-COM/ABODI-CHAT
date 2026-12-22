"use client";

import { useState } from "react";
import { ArrowLeft, LockKeyhole, QrCode, Sparkles, UsersRound } from "lucide-react";

type View = "home" | "create" | "join";

export default function HomePage() {
  const [view, setView] = useState<View>("home");
  const [roomCode, setRoomCode] = useState("");

  return (
    <main className="shell">
      <header className="topbar">
        <a className="wordmark" href="/" aria-label="ABODI CHAT">
          <span className="wordmark-en">ABODI CHAT</span>
          <span className="wordmark-ar">عبودي شات</span>
        </a>
        <span className="private-label"><LockKeyhole size={14} /> مساحة خاصة</span>
      </header>

      <section className="hero" aria-labelledby="hero-title">
        <div className="hero-mark"><span /><span /><span /></div>
        <p className="eyebrow">A PRIVATE SPACE FOR TWO</p>
        <h1 id="hero-title">الكلام بينكم،<br /><span>لحظة بلحظة.</span></h1>
        <p className="intro">مساحة هادئة تجمع شخصين فقط. اكتب ما تريد، وسيظهر للطرف الآخر مباشرة.</p>

        {view === "home" && (
          <div className="action-stack">
            <button className="primary-button" onClick={() => setView("create")}>
              <QrCode size={19} /> إنشاء غرفة خاصة
            </button>
            <button className="secondary-button" onClick={() => setView("join")}>
              الانضمام إلى غرفة <ArrowLeft size={17} />
            </button>
          </div>
        )}

        {view === "create" && (
          <div className="panel">
            <div className="panel-icon"><QrCode size={22} /></div>
            <h2>إنشاء غرفة جديدة</h2>
            <p>ستنشئ غرفة خاصة بك، ثم تشارك رمز QR مع الشخص الآخر.</p>
            <div className="notice">سيتم تفعيل إنشاء الغرف بعد ربط قاعدة البيانات الآمنة.</div>
            <button className="primary-button" disabled>إنشاء الغرفة</button>
            <button className="text-button" onClick={() => setView("home")}>رجوع</button>
          </div>
        )}

        {view === "join" && (
          <div className="panel">
            <div className="panel-icon"><UsersRound size={22} /></div>
            <h2>الانضمام إلى غرفة</h2>
            <p>أدخل رمز الدعوة الذي شاركه معك الطرف الآخر.</p>
            <label className="field-label" htmlFor="room-code">رمز الغرفة</label>
            <input
              id="room-code"
              className="code-input"
              inputMode="text"
              autoComplete="off"
              maxLength={8}
              placeholder="أدخل الرمز هنا"
              value={roomCode}
              onChange={(event) => setRoomCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
            />
            <div className="notice">سيتم تفعيل الانضمام والتحقق من الدعوة بعد إعداد Supabase.</div>
            <button className="primary-button" disabled={roomCode.length < 6}>الانضمام</button>
            <button className="text-button" onClick={() => setView("home")}>رجوع</button>
          </div>
        )}
      </section>

      <footer className="footer">
        <div><Sparkles size={14} /><span>رسالتك الأخيرة فقط تبقى ظاهرة</span></div>
        <span className="footer-lock"><LockKeyhole size={13} /> مشفّر الوصول بالغرفة</span>
      </footer>
    </main>
  );
}