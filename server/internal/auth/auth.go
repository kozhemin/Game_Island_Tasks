package auth

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"time"
)

const (
	RoleParent = "parent"
	RoleChild  = "child"

	SessionTTL = 30 * 24 * time.Hour
)

type Session struct {
	Token     string
	Role      string
	Login     string
	ExpiresAt time.Time
}

type SessionStore interface {
	CreateSession(ctx context.Context, token string, session Session) error
	GetSession(ctx context.Context, token string) (Session, bool)
	DeleteSession(ctx context.Context, token string)
}

type Manager struct {
	sessions SessionStore
	accounts map[string]account
}

type account struct {
	password string
	role     string
}

func NewManager(parentLogin, parentPassword, childLogin, childPassword string, sessions SessionStore) *Manager {
	manager := &Manager{
		sessions: sessions,
		accounts: map[string]account{},
	}
	if parentLogin != "" {
		manager.accounts[parentLogin] = account{password: parentPassword, role: RoleParent}
	}
	if childLogin != "" {
		manager.accounts[childLogin] = account{password: childPassword, role: RoleChild}
	}
	return manager
}

func (m *Manager) Login(ctx context.Context, login, password string) (Session, bool) {
	acc, ok := m.accounts[login]
	if !ok || acc.password == "" || acc.password != password {
		return Session{}, false
	}
	session := Session{
		Token:     newToken(),
		Role:      acc.role,
		Login:     login,
		ExpiresAt: time.Now().Add(SessionTTL),
	}
	if err := m.sessions.CreateSession(ctx, session.Token, session); err != nil {
		return Session{}, false
	}
	return session, true
}

func (m *Manager) Session(ctx context.Context, token string) (Session, bool) {
	if token == "" {
		return Session{}, false
	}
	return m.sessions.GetSession(ctx, token)
}

func (m *Manager) Logout(ctx context.Context, token string) {
	m.sessions.DeleteSession(ctx, token)
}

func newToken() string {
	buffer := make([]byte, 32)
	if _, err := rand.Read(buffer); err != nil {
		panic(err)
	}
	return hex.EncodeToString(buffer)
}
