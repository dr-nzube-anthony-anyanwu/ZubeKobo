package provider

import (
	"bufio"
	"bytes"
	"encoding/json"
	"fmt"
	"hash/crc32"
	"io"
	"os"
	"time"
)

const header = "ZubeKobo simulator v1\n"

type event struct {
	Ref      string
	Request  PaymentRequest
	Accepted time.Time
	Status   Status
}

// Create creates a new single-writer journal. It never overwrites an existing run.
func Create(path string, now func() time.Time, capacity int) (*Simulator, error) {
	f, err := os.OpenFile(path, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0600)
	if err != nil {
		return nil, ErrStorage
	}
	s := New(now, capacity)
	s.file = f
	if err := s.write([]byte(header)); err != nil {
		f.Close()
		return nil, err
	}
	return s, nil
}

// Open restores an existing journal. The previous owner must have stopped.
func Open(path string, now func() time.Time, capacity int) (*Simulator, error) {
	f, err := os.OpenFile(path, os.O_RDWR|os.O_APPEND, 0)
	if err != nil {
		return nil, ErrStorage
	}
	s := New(now, capacity)
	s.file = f
	if !s.restore() {
		f.Close()
		return nil, ErrStorage
	}
	return s, nil
}

func (s *Simulator) Close() error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.unavailable = true
	if s.file != nil {
		err := s.file.Close()
		s.file = nil
		if err != nil {
			return ErrStorage
		}
	}
	return nil
}

// Each reference contributes one acceptance and at most one final transition.
// A checksum detects accidental damage, not malicious edits.
func (e event) line() ([]byte, error) {
	data, err := json.Marshal(e)
	if err != nil {
		return nil, err
	}
	return fmt.Appendf(nil, "%08x %s\n", crc32.ChecksumIEEE(data), data), nil
}

func (s *Simulator) persist(ref string, r *record) error {
	if s.file == nil {
		return nil
	}
	line, err := (event{ref, r.request, r.accepted, r.status}).line()
	if err != nil {
		return ErrStorage
	}
	return s.write(line)
}

func (s *Simulator) write(line []byte) error {
	if _, err := s.file.Write(line); err != nil || s.file.Sync() != nil {
		// The last write might have landed. Require recovery before any retry.
		s.unavailable = true
		return ErrStorage
	}
	return nil
}

func (s *Simulator) restore() bool {
	reader := bufio.NewReader(s.file)
	if first, err := reader.ReadSlice('\n'); err != nil || string(first) != header {
		return false
	}
	for {
		line, err := reader.ReadSlice('\n')
		if err == io.EOF && len(line) == 0 {
			return true
		}
		if err != nil || len(line) < 10 {
			return false
		}
		var e event
		if json.Unmarshal(line[9:], &e) != nil {
			return false
		}
		canonical, err := e.line()
		if err != nil || !bytes.Equal(line, canonical) || !s.apply(e) {
			return false
		}
	}
}

func (s *Simulator) apply(e event) bool {
	if !ValidReference(e.Ref) || !e.Request.Valid() {
		return false
	}
	r, exists := s.records[e.Ref]
	if !exists {
		if len(s.records) >= s.capacity {
			return false
		}
		r = &record{request: e.Request, accepted: e.Accepted, status: Pending}
		if r.resolve(e.Accepted) != e.Status {
			return false
		}
		s.records[e.Ref] = r
		return true
	}
	if r.request != e.Request || !r.accepted.Equal(e.Accepted) || r.status != Pending {
		return false
	}
	return r.resolve(r.accepted.Add(decisionDelay)) == e.Status && e.Status != Pending
}
