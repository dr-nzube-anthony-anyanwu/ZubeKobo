package paymenthttp

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"net/http"
	"regexp"
	"strconv"
	"sync"
	"time"
)

const maxNonces = 4096

var noncePattern = regexp.MustCompile("^[0-9a-f]{32}$")
var tracePattern = regexp.MustCompile("^[a-zA-Z0-9_-]{1,64}$")

type verifier struct {
	key  []byte
	now  func() time.Time
	mu   sync.Mutex
	seen map[string]int64
}

func single(r *http.Request, name string) string {
	values := r.Header.Values(name)
	if len(values) != 1 {
		return ""
	}
	return values[0]
}

func millis(s string) int64 {
	n, err := strconv.ParseInt(s, 10, 64)
	if err != nil || len(s) != 13 || strconv.FormatInt(n, 10) != s {
		return 0
	}
	return n
}

func (v *verifier) verify(r *http.Request, data []byte) (time.Duration, int) {
	stamp := millis(single(r, "X-Timestamp"))
	end := millis(single(r, "X-Deadline"))
	nonce := single(r, "X-Nonce")
	trace := single(r, "X-Trace-Id")
	signature := single(r, "X-Signature")
	if stamp <= 0 || end <= stamp || end-stamp > 3000 || !noncePattern.MatchString(nonce) || !tracePattern.MatchString(trace) || len(signature) != 64 {
		return 0, 401
	}
	proof, err := hex.DecodeString(signature)
	if err != nil {
		return 0, 401
	}
	mac := hmac.New(sha256.New, v.key)
	fmt.Fprintf(mac, "pay-v1\n%s\n%s\n%d\n%d\n%s\n%s\n%x", r.Method, r.URL.Path, stamp, end, nonce, trace, sha256.Sum256(data))
	if !hmac.Equal(mac.Sum(nil), proof) {
		return 0, 401
	}

	// Claim the nonce atomically, only after proving the caller owns the key.
	v.mu.Lock()
	defer v.mu.Unlock()
	now := v.now().UnixMilli()
	if stamp > now || end <= now {
		return 0, 401
	}
	if v.seen[nonce] > now {
		return 0, 401
	}
	if len(v.seen) >= maxNonces {
		for id, expires := range v.seen {
			if expires <= now {
				delete(v.seen, id)
			}
		}
		if len(v.seen) >= maxNonces {
			return 0, 503
		}
	}
	v.seen[nonce] = now + 60000
	return time.Duration(end-now) * time.Millisecond, 0
}
