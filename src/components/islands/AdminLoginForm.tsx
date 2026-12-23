import { useState, type FormEvent } from 'react';

export default function AdminLoginForm() {
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || '로그인에 실패했습니다.');
        return;
      }
      window.location.href = '/admin';
    } catch {
      setError('서버에 연결하지 못했습니다.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-wrap">
      <div className="card login-card">
        <p className="hero-kicker" style={{ marginBottom: '0.4rem' }}>
          Admin Access
        </p>
        <h1 className="card-title" style={{ fontSize: '1.5rem' }}>
          관리자 로그인
        </h1>
        <p className="card-desc">
          방문 히스토리와 문의·답변 내역을 관리하고 실시간 웹 알림을 수신할 수 있습니다.
        </p>

        {error && (
          <div className="alert alert-error" role="alert" style={{ marginBottom: '0.9rem' }}>
            {error}
          </div>
        )}

        <form className="form-stack" onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="admin-password">관리자 비밀번호</label>
            <input
              id="admin-password"
              className="input"
              type="password"
              placeholder="ADMIN_PASSWORD 입력"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoFocus
            />
          </div>
          <button
            id="admin-login-submit"
            type="submit"
            className="btn btn-primary"
            disabled={loading}
          >
            {loading ? '확인 중...' : '로그인'}
          </button>
        </form>
        <p style={{ margin: '1rem 0 0', fontSize: '0.8rem', color: 'var(--ink-muted)' }}>
          로컬 기본값은 <code>.env</code> 또는 <code>docker-compose.yml</code>의 <code>ADMIN_PASSWORD</code>를 참고하세요.
        </p>
      </div>
    </div>
  );
}
