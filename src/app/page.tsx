"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import { ArrowLeft, Check, LockKeyhole, QrCode, Sparkles, UsersRound } from "lucide-react";

type View = "home" | "create" | "join";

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

function HomeContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlToken = searchParams.get("token") ?? "";
  const [view, setView] = useState<View>(urlToken ? "join" : "home");
  const [inviteInput, setInviteInput] = useState(urlToken);
  const [inviteUrl, setInviteUrl] = useState("");
  const [roomId, setRoomId] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const attemptedTokenRef = useRef("");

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

  const joinRoom = useCallback(async (value = inviteInput) => {
    const token = getInviteToken(value);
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
      router.replace(`/room/${data.roomId}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "حدث خطأ غير متوقع.");
      setLoading(false);
    }
  }, [inviteInput, router]);

  useEffect(() => {
    if (!urlToken || attemptedTokenRef.current === urlToken) return;
    attemptedTokenRef.current = urlToken;
    void joinRoom(urlToken);
  }, [urlToken, joinRoom]);

  return (
    <main className="shell">
      <header className="topbar">
        <Link className="wordmark" href="/" aria-label="ABODI CHAT">
          <span className="wordmark-en">ABODI CHAT</span>
          <span className="wordmark-ar">عبودي شات</span>
        </Link>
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
                <button className="primary-button" onClick={() => router.push(`/room/${roomId}`)}>
                  دخول غرفة الكتابة
                </button>
                <p className="room-reference">معرّف الغرفة: {roomId}</p>
              </>
            )}
            {error && <p className="error-message" role="alert">{error}</p>}
            <button className="text-button" onClick={() => { setView("home"); setInviteUrl(""); setError(""); }}>رجوع</button>
          </div>
        )}

        {view === "join" && urlToken && loading && (
          <div className="panel" role="status" aria-live="polite">
            <div className="panel-icon"><LockKeyhole size={22} /></div>
            <h2>جارٍ الانضمام إلى الغرفة</h2>
            <p>يتم التحقق من الدعوة وفتح مساحة الكتابة مباشرة...</p>
          </div>
        )}

        {view === "join" && !(urlToken && loading) && (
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
            <button className="primary-button" onClick={() => void joinRoom()} disabled={loading || !inviteInput.trim()}>
              {loading ? "جارٍ التحقق..." : "الانضمام إلى الغرفة"}
            </button>
            <button className="text-button" onClick={() => { setView("home"); setError(""); }}>رجوع</button>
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

export default function HomePage() {
  return (
    <Suspense fallback={<main className="shell" aria-busy="true" />}>
      <HomeContent />
    </Suspense>
  );
}
