"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import { ArrowLeft, Check, LockKeyhole, QrCode, Sparkles, UsersRound } from "lucide-react";

type View = "home" | "create" | "join" | "joined";

function getInviteToken(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return "";
  try {
    const url = new URL(trimmed);
    return url.searchParams.get("token") ?? "";
  } catch {
    return trimmed;
  }
}

export default function HomePage() {
  const router = useRouter();
  const [view, setView] = useState<View>("home");
  const [inviteInput, setInviteInput] = useState("");
  const [inviteUrl, setInviteUrl] = useState("");
  const [roomId, setRoomId] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const token = new URLSearchParams(window.location.search).get("token");
    if (token) {
      setInviteInput(token);
      setView("join");
    }
  }, []);

  async function createRoom() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/rooms", { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "تعذر إنشاء الغرفة.");
      setRoomId(data.roomId);
      setInviteUrl(data.inviteUrl);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "حدث خطأ غير متوقع.");
    } finally {
      setLoading(false);
    }
  }

  async function joinRoom() {
    const token = getInviteToken(inviteInput);
    if (!token) {
      setError("أدخل رابط الدعوة أو رمز QR صالحاً.");
      return;
    }

    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/rooms/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "تعذر الانضمام إلى الغرفة.");
      setRoomId(data.roomId);
      setView("joined");
      router.replace("/");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "حدث خطأ غير متوقع.");
    } finally {
      setLoading(false);
    }
  }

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
            <button className="primary-button" onClick={() => { setView("create"); setError(""); }}>
              <QrCode size={19} /> إنشاء غرفة خاصة
            </button>
            <button className="secondary-button" onClick={() => { setView("join"); setError(""); }}>
              الانضمام إلى غرفة <ArrowLeft size={17} />
            </button>
          </div>
        )}

        {view === "create" && (
          <div className="panel">
            <div className="panel-icon"><QrCode size={22} /></div>
            <h2>إنشاء غرفة جديدة</h2>
            <p>أنشئ غرفتك وشارك رمز QR مع الشخص الآخر. صلاحية الدعوة عشر دقائق ولمرة واحدة.</p>
            {!inviteUrl ? (
              <button className="primary-button" onClick={createRoom} disabled={loading}>
                {loading ? "جارٍ إنشاء الغرفة..." : "إنشاء الغرفة"}
              </button>
            ) : (
              <>
                <div className="qr-frame">
                  <QRCodeSVG value={inviteUrl} size={220} level="H" />
                </div>
                <div className="notice">امسح الرمز بكاميرا الهاتف للانضمام. الدعوة صالحة لمدة 10 دقائق.</div>
                <button className="secondary-button" onClick={() => navigator.clipboard.writeText(inviteUrl)}>
                  نسخ رابط الدعوة
                </button>
                <p className="room-reference">معرّف الغرفة: {roomId}</p>
              </>
            )}
            {error && <p className="error-message" role="alert">{error}</p>}
            <button className="text-button" onClick={() => { setView("home"); setInviteUrl(""); setError(""); }}>رجوع</button>
          </div>
        )}

        {view === "join" && (
          <div className="panel">
            <div className="panel-icon"><UsersRound size={22} /></div>
            <h2>الانضمام إلى غرفة</h2>
            <p>افتح رابط QR الذي شاركه معك الطرف الآخر، أو الصق رابط الدعوة هنا.</p>
            <label className="field-label" htmlFor="invite-token">رابط الدعوة أو الرمز</label>
            <input
              id="invite-token"
              className="code-input"
              inputMode="url"
              autoComplete="off"
              maxLength={1000}
              placeholder="الصق رابط الدعوة هنا"
              value={inviteInput}
              onChange={(event) => setInviteInput(event.target.value)}
            />
            {error && <p className="error-message" role="alert">{error}</p>}
            <button className="primary-button" onClick={joinRoom} disabled={loading || !inviteInput.trim()}>
              {loading ? "جارٍ التحقق..." : "الانضمام إلى الغرفة"}
            </button>
            <button className="text-button" onClick={() => { setView("home"); setError(""); }}>رجوع</button>
          </div>
        )}

        {view === "joined" && (
          <div className="panel">
            <div className="panel-icon"><Check size={22} /></div>
            <h2>تم الانضمام بنجاح</h2>
            <p>تم تأكيد عضويتك في الغرفة الخاصة.</p>
            <div className="notice">تم تجهيز الجلسة الآمنة. واجهة الكتابة المباشرة ستكون في المرحلة التالية.</div>
            <p className="room-reference">معرّف الغرفة: {roomId}</p>
          </div>
        )}
      </section>

      <footer className="footer">
        <div><Sparkles size={14} /><span>رسالتك الأخيرة فقط تبقى ظاهرة</span></div>
        <span className="footer-lock"><LockKeyhole size={13} /> وصول خاص بعضوية الغرفة</span>
      </footer>
    </main>
  );
}
