"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight, Check, Eraser, LockKeyhole, Wifi, WifiOff } from "lucide-react";

type ServerMessage = {
  type: string;
  content?: string;
  ownDraft?: string;
  peerDraft?: string;
  lastCompletedMessage?: string | null;
  message?: string;
  connected?: boolean;
  peerConnected?: boolean;
  participantSlot?: number;
};

export default function WritingRoomPage() {
  const { roomId } = useParams<{ roomId: string }>();
  const router = useRouter();
  const socketRef = useRef<WebSocket | null>(null);
  const reconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const draftTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const draftRef = useRef("");
  const hasLocalEdits = useRef(false);
  const hasSnapshot = useRef(false);
  const [draft, setDraft] = useState("");
  const [peerDraft, setPeerDraft] = useState("");
  const [lastCompleted, setLastCompleted] = useState("");
  const [connected, setConnected] = useState(false);
  const [peerConnected, setPeerConnected] = useState(false);
  const [participantSlot, setParticipantSlot] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [authorized, setAuthorized] = useState(false);

  const transmit = useCallback((payload: { type: string; content: string }) => {
    const socket = socketRef.current;
    if (socket?.readyState !== WebSocket.OPEN) return false;
    socket.send(JSON.stringify(payload));
    return true;
  }, []);

  useEffect(() => {
    let active = true;
    let retryDelay = 1000;

    async function connect() {
      try {
        const response = await fetch("/api/rooms/session", { cache: "no-store" });
        if (!response.ok) {
          if (active) router.replace("/");
          return;
        }
        const session = await response.json();
        if (!active || session.roomId !== roomId) {
          if (active) router.replace("/");
          return;
        }
        setAuthorized(true);
        setParticipantSlot(session.participantSlot);

        const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
        hasSnapshot.current = false;
        const socket = new WebSocket(`${protocol}//${window.location.host}/ws`);
        socketRef.current = socket;

        socket.onopen = () => {
          if (!active) return socket.close();
          retryDelay = 1000;
          setConnected(true);
          setError("");
        };
        socket.onmessage = (event) => {
          let message: ServerMessage;
          try { message = JSON.parse(String(event.data)) as ServerMessage; } catch { return; }
          if (message.type === "snapshot") {
            hasSnapshot.current = true;
            if (hasLocalEdits.current) {
              const sent = transmit({ type: draftRef.current ? "draft" : "clear", content: draftRef.current });
              if (sent && hasSnapshot.current) hasLocalEdits.current = false;
            } else {
              setDraft(message.ownDraft ?? "");
              draftRef.current = message.ownDraft ?? "";
            }
            setPeerDraft(message.peerDraft ?? "");
            setPeerConnected(Boolean(message.peerConnected));
            setLastCompleted(message.lastCompletedMessage ?? "");
          } else if (message.type === "draft") {
            setPeerDraft(message.content ?? "");
            setPeerConnected(true);
          } else if (message.type === "clear") {
            setPeerDraft("");
          } else if (message.type === "completed") {
            setLastCompleted(message.content ?? "");
            if (message.participantSlot === session.participantSlot) {
              setDraft("");
              draftRef.current = "";
              hasLocalEdits.current = false;
            } else {
              setPeerDraft("");
            }
          } else if (message.type === "presence") {
            setPeerConnected(Boolean(message.connected));
          } else if (message.type === "error") {
            setError(message.message ?? "حدث خطأ في الاتصال.");
          }
        };
        socket.onclose = () => {
          if (!active) return;
          setConnected(false);
          socketRef.current = null;
          reconnectTimer.current = setTimeout(connect, retryDelay);
          retryDelay = Math.min(retryDelay * 2, 15000);
        };
        socket.onerror = () => setConnected(false);
      } catch {
        if (active) setError("تعذر الاتصال بالغرفة. جارٍ إعادة المحاولة.");
      }
    }

    void connect();
    return () => {
      active = false;
      if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
      if (draftTimer.current) clearTimeout(draftTimer.current);
      socketRef.current?.close();
      socketRef.current = null;
    };
  }, [roomId, router, transmit]);

  function updateDraft(value: string) {
    setDraft(value);
    draftRef.current = value;
    hasLocalEdits.current = true;
    if (draftTimer.current) clearTimeout(draftTimer.current);
    draftTimer.current = setTimeout(() => {
      const sent = transmit({ type: value ? "draft" : "clear", content: value });
      if (sent && hasSnapshot.current) hasLocalEdits.current = false;
    }, 70);
  }

  function clearDraft() {
    if (draftTimer.current) clearTimeout(draftTimer.current);
    setDraft("");
    draftRef.current = "";
    const sent = transmit({ type: "clear", content: "" });
    hasLocalEdits.current = !sent || !hasSnapshot.current;
  }

  function completeDraft() {
    if (!draft.trim()) return;
    if (draftTimer.current) clearTimeout(draftTimer.current);
    transmit({ type: "complete", content: draft });
  }

  if (!authorized) {
    return <main className="room-shell"><p className="room-loading">جارٍ التحقق من عضوية الغرفة...</p></main>;
  }

  return (
    <main className="room-shell">
      <header className="room-header">
        <Link href="/" className="room-back"><ArrowRight size={18} /> الرئيسية</Link>
        <div className="room-brand"><span>ABODI CHAT</span><small>عبودي شات</small></div>
        <div className={connected ? "connection-state online" : "connection-state"}>
          {connected ? <Wifi size={15} /> : <WifiOff size={15} />}
          {connected ? "متصل" : "إعادة الاتصال"}
        </div>
      </header>

      <section className="room-content">
        <div className="room-heading">
          <span className="room-kicker"><LockKeyhole size={13} /> جلسة خاصة محمية</span>
          <h1>مساحة الكتابة</h1>
          <p>اكتب بحرية؛ سيظهر ما تكتبه للطرف الآخر مباشرة.</p>
        </div>

        <section className="completed-card" aria-live="polite">
          <div className="section-label"><Check size={15} /> آخر رسالة مكتملة</div>
          <p>{lastCompleted || "لا توجد رسالة مكتملة بعد."}</p>
        </section>

        <div className="writing-grid">
          <section className="writing-card own-writing">
            <div className="writing-card-head">
              <div><span className="participant-dot own-dot" /> مساحتك</div>
              <span className="writing-hint">تظهر كتابتك مباشرة</span>
            </div>
            <textarea
              value={draft}
              onChange={(event) => updateDraft(event.target.value)}
              maxLength={10000}
              placeholder="ابدأ الكتابة هنا..."
              aria-label="مساحة الكتابة الخاصة بك"
              dir="auto"
            />
            <div className="writing-actions">
              <span className="character-count">{draft.length.toLocaleString("ar")} / 10,000</span>
              <div>
                <button className="clear-button" onClick={clearDraft} disabled={!draft}><Eraser size={15} /> مسح</button>
                <button className="complete-button" onClick={completeDraft} disabled={!draft.trim() || !connected}><Check size={16} /> إنهاء الكتابة</button>
              </div>
            </div>
          </section>

          <section className="writing-card peer-writing">
            <div className="writing-card-head">
              <div><span className="participant-dot peer-dot" /> مساحة الطرف الآخر</div>
              <span className="writing-hint">{peerConnected ? "يكتب الآن" : "بانتظار الاتصال"}</span>
            </div>
            <div className="peer-draft" dir="auto" aria-live="polite">
              {peerDraft || <span className="empty-draft">ستظهر كتابة الطرف الآخر هنا...</span>}
            </div>
            <div className="writing-actions">
              <span className="character-count">{peerDraft.length.toLocaleString("ar")} حرف</span>
              <span className="read-only-label">عرض فقط</span>
            </div>
          </section>
        </div>

        {error && <p className="room-error" role="status">{error}</p>}
        <p className="room-privacy-note">لا يتم حفظ سجل للمحادثة. تبقى الرسالة المكتملة الأخيرة فقط، والمسودات الحالية لكل طرف.</p>
      </section>
      <footer className="room-footer"><span>الغرفة خاصة بعضوين فقط</span><span>العضو {participantSlot ?? "—"} · {roomId.slice(0, 8)}</span></footer>
    </main>
  );
}
