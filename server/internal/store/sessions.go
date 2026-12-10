package store

import (
	"context"
	"time"

	"island/internal/auth"
)

func (s *Store) CreateSession(ctx context.Context, token string, session auth.Session) error {
	if _, err := s.db.ExecContext(ctx, "DELETE FROM sessions WHERE expires_at < ?", time.Now().UTC().Format(time.RFC3339)); err != nil {
		return err
	}
	_, err := s.db.ExecContext(ctx,
		"INSERT INTO sessions (token, role, login, expires_at) VALUES (?, ?, ?, ?)",
		token, session.Role, session.Login, session.ExpiresAt.UTC().Format(time.RFC3339))
	return err
}

func (s *Store) GetSession(ctx context.Context, token string) (auth.Session, bool) {
	var (
		session   auth.Session
		expiresAt string
	)
	err := s.db.QueryRowContext(ctx,
		"SELECT token, role, login, expires_at FROM sessions WHERE token = ?", token).
		Scan(&session.Token, &session.Role, &session.Login, &expiresAt)
	if err != nil {
		return auth.Session{}, false
	}
	parsed, parseErr := time.Parse(time.RFC3339, expiresAt)
	if parseErr != nil {
		return auth.Session{}, false
	}
	session.ExpiresAt = parsed
	if time.Now().After(parsed) {
		_, _ = s.db.ExecContext(ctx, "DELETE FROM sessions WHERE token = ?", token)
		return auth.Session{}, false
	}
	return session, true
}

func (s *Store) DeleteSession(ctx context.Context, token string) {
	_, _ = s.db.ExecContext(ctx, "DELETE FROM sessions WHERE token = ?", token)
}
