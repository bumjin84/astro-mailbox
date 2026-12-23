import { useEffect, useState, type FormEvent } from 'react';

type InquiryStatus = 'pending' | 'answered' | 'closed';

interface InquiryItem {
  id: string;
  ticketCode: string;
  authorName: string;
  title: string;
  message: string;
  status: InquiryStatus;
  replyCount: number;
  createdAt: string;
  updatedAt: string;
}

interface ReplyItem {
  id: string;
  inquiryId: string;
  senderRole: 'visitor' | 'admin';
  senderName: string;
  body: string;
  createdAt: string;
}

interface ThreadData {
  inquiry: InquiryItem;
  replies: ReplyItem[];
}

const STATUS_LABEL: Record<InquiryStatus, string> = {
  pending: '답변 대기',
  answered: '답변 완료',
  closed: '종료',
};

const STORAGE_KEY = 'astro_mailbox_recent_tickets';

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString('ko-KR', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export default function MailboxClient() {
  const [authorName, setAuthorName] = useState('');
  const [authorContact, setAuthorContact] = useState('');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [issuedCode, setIssuedCode] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const [lookupCode, setLookupCode] = useState('');
  const [lookingUp, setLookingUp] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [thread, setThread] = useState<ThreadData | null>(null);
  const [recentCodes, setRecentCodes] = useState<string[]>([]);

  const [replyBody, setReplyBody] = useState('');
  const [replySubmitting, setReplySubmitting] = useState(false);
  const [replyFeedback, setReplyFeedback] = useState<string | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          setRecentCodes(parsed.filter((v): v is string => typeof v === 'string').slice(0, 6));
        }
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  const saveRecentCode = (code: string) => {
    setRecentCodes((prev) => {
      const next = [code, ...prev.filter((c) => c !== code)].slice(0, 6);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const fetchThread = async (code: string) => {
    const normalized = code.trim().toUpperCase();
    if (!normalized) return;

    setLookingUp(true);
    setLookupError(null);
    setReplyFeedback(null);

    try {
      const res = await fetch(`/api/inquiries/${encodeURIComponent(normalized)}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setThread(null);
        setLookupError(data.error || '조회에 실패했습니다.');
        return;
      }
      setThread(data as ThreadData);
      setLookupCode(normalized);
      saveRecentCode(normalized);
    } catch {
      setLookupError('서버와 통신하지 못했습니다.');
    } finally {
      setLookingUp(false);
    }
  };

  const handleSubmitInquiry = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setSubmitError(null);
    setIssuedCode(null);
    setCopied(false);

    try {
      const res = await fetch('/api/inquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          authorName,
          authorContact,
          title,
          message,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSubmitError(data.error || '문의 접수에 실패했습니다.');
        return;
      }

      const created = data as ThreadData;
      const code = created.inquiry.ticketCode;
      setIssuedCode(code);
      setThread(created);
      setLookupCode(code);
      saveRecentCode(code);
      setTitle('');
      setMessage('');
    } catch {
      setSubmitError('네트워크 오류가 발생했습니다.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLookupSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await fetchThread(lookupCode);
  };

  const handleCopyCode = async () => {
    if (!issuedCode) return;
    try {
      await navigator.clipboard.writeText(issuedCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  const handleVisitorReply = async (e: FormEvent) => {
    e.preventDefault();
    if (!thread || !replyBody.trim()) return;

    setReplySubmitting(true);
    setReplyFeedback(null);
    setLookupError(null);

    try {
      const res = await fetch(
        `/api/inquiries/${encodeURIComponent(thread.inquiry.ticketCode)}/reply`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            senderName: thread.inquiry.authorName,
            body: replyBody,
          }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setLookupError(data.error || '답글 등록에 실패했습니다.');
        return;
      }

      setThread((prev) =>
        prev
          ? {
              inquiry: { ...prev.inquiry, status: 'pending', replyCount: prev.replyCount + 1 },
              replies: [...prev.replies, data.reply as ReplyItem],
            }
          : prev
      );
      setReplyBody('');
      setReplyFeedback('추가 메시지가 등록되었습니다. 관리자에게 알림이 전송되었습니다.');
    } catch {
      setLookupError('네트워크 오류가 발생했습니다.');
    } finally {
      setReplySubmitting(false);
    }
  };

  return (
    <div className="mailbox-grid">
      {/* Left: New Inquiry Form */}
      <section className="card" aria-labelledby="compose-title">
        <h2 id="compose-title" className="card-title">새 문의 편지 남기기</h2>
        <p className="card-desc">
          등록 즉시 PostgreSQL에 저장되며, 관리자 콘솔로 실시간 알림(SSE + Web Push)이 전송됩니다.
        </p>

        {issuedCode && (
          <div className="ticket-banner" role="status">
            <div>
              <div style={{ fontSize: '0.8rem', color: 'var(--ink-secondary)' }}>
                문의가 접수되었습니다 · 조회 코드
              </div>
              <div id="issued-ticket-code" className="ticket-code">
                {issuedCode}
              </div>
            </div>
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleCopyCode}>
              {copied ? '복사됨' : '코드 복사'}
            </button>
          </div>
        )}

        {submitError && (
          <div className="alert alert-error" role="alert" style={{ marginBottom: '0.9rem' }}>
            {submitError}
          </div>
        )}

        <form className="form-stack" onSubmit={handleSubmitInquiry}>
          <div className="form-row-2">
            <div className="field">
              <label htmlFor="inquiry-author">작성자 이름 *</label>
              <input
                id="inquiry-author"
                className="input"
                type="text"
                placeholder="홍길동"
                value={authorName}
                onChange={(e) => setAuthorName(e.target.value)}
                required
                maxLength={60}
              />
            </div>
            <div className="field">
              <label htmlFor="inquiry-contact">연락처 (선택 · 관리자만 열람)</label>
              <input
                id="inquiry-contact"
                className="input"
                type="text"
                placeholder="이메일 또는 메신저"
                value={authorContact}
                onChange={(e) => setAuthorContact(e.target.value)}
                maxLength={120}
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="inquiry-title">제목 *</label>
            <input
              id="inquiry-title"
              className="input"
              type="text"
              placeholder="궁금한 내용을 한 줄로 적어 주세요"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              maxLength={120}
            />
          </div>

          <div className="field">
            <label htmlFor="inquiry-message">문의 내용 *</label>
            <textarea
              id="inquiry-message"
              className="textarea"
              placeholder="문의 또는 전달하실 메시지를 작성해 주세요."
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              required
              maxLength={3000}
            />
          </div>

          <button id="inquiry-submit" type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? '전송 중...' : '편지 보내기'}
          </button>
        </form>
      </section>

      {/* Right: Ticket Lookup & Reply Thread */}
      <section className="card" aria-labelledby="lookup-title">
        <h2 id="lookup-title" className="card-title">내 편지함 조회 & 대화</h2>
        <p className="card-desc">
          발급받은 조회 코드(예: <code>MB-A1B2C3</code>)로 관리자 답변을 확인하고 추가 메시지를 남길 수 있습니다.
        </p>

        <form className="lookup-row" onSubmit={handleLookupSubmit}>
          <input
            id="ticket-lookup-input"
            className="input"
            type="text"
            placeholder="조회 코드 입력 (예: MB-A1B2C3)"
            value={lookupCode}
            onChange={(e) => setLookupCode(e.target.value)}
          />
          <button id="ticket-lookup-btn" type="submit" className="btn btn-secondary" disabled={lookingUp}>
            {lookingUp ? '조회 중...' : '조회'}
          </button>
        </form>

        {recentCodes.length > 0 && (
          <div className="recent-codes">
            <span>최근 코드:</span>
            {recentCodes.map((code) => (
              <button
                key={code}
                type="button"
                className="chip-btn"
                onClick={() => void fetchThread(code)}
              >
                {code}
              </button>
            ))}
          </div>
        )}

        {lookupError && (
          <div className="alert alert-error" role="alert" style={{ marginBottom: '0.9rem' }}>
            {lookupError}
          </div>
        )}

        {replyFeedback && (
          <div className="alert alert-success" role="status" style={{ marginBottom: '0.9rem' }}>
            {replyFeedback}
          </div>
        )}

        {!thread ? (
          <div className="empty-state">
            새 문의를 보내거나 조회 코드를 입력하면 대화 내역이 이곳에 표시됩니다.
          </div>
        ) : (
          <div className="thread-box" id="visitor-thread">
            <div className="thread-head">
              <div>
                <h3 className="thread-title">{thread.inquiry.title}</h3>
                <div className="thread-meta">
                  {thread.inquiry.ticketCode} · {thread.inquiry.authorName} ·{' '}
                  {formatTime(thread.inquiry.createdAt)}
                </div>
              </div>
              <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
                <span className={`badge badge-${thread.inquiry.status}`}>
                  {STATUS_LABEL[thread.inquiry.status]}
                </span>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => void fetchThread(thread.inquiry.ticketCode)}
                >
                  새로고침
                </button>
              </div>
            </div>

            <div className="messages">
              <div className="msg">
                <div className="msg-head">
                  <strong>{thread.inquiry.authorName}</strong>
                  <span>최초 문의 · {formatTime(thread.inquiry.createdAt)}</span>
                </div>
                <p className="msg-body">{thread.inquiry.message}</p>
              </div>

              {thread.replies.map((reply) => (
                <div
                  key={reply.id}
                  className={`msg${reply.senderRole === 'admin' ? ' msg-admin' : ''}`}
                >
                  <div className="msg-head">
                    <strong>
                      {reply.senderName} {reply.senderRole === 'admin' ? '(관리자)' : ''}
                    </strong>
                    <span>{formatTime(reply.createdAt)}</span>
                  </div>
                  <p className="msg-body">{reply.body}</p>
                </div>
              ))}
            </div>

            {thread.inquiry.status !== 'closed' && (
              <form className="form-stack" onSubmit={handleVisitorReply}>
                <div className="field">
                  <label htmlFor="visitor-reply-body">추가 메시지 보내기</label>
                  <textarea
                    id="visitor-reply-body"
                    className="textarea"
                    style={{ minHeight: '84px' }}
                    placeholder="답변에 대한 추가 질문을 남기면 관리자에게 알림이 전송됩니다."
                    value={replyBody}
                    onChange={(e) => setReplyBody(e.target.value)}
                    required
                    maxLength={2000}
                  />
                </div>
                <button
                  id="visitor-reply-submit"
                  type="submit"
                  className="btn btn-primary btn-sm"
                  disabled={replySubmitting}
                >
                  {replySubmitting ? '전송 중...' : '추가 답글 남기기'}
                </button>
              </form>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
