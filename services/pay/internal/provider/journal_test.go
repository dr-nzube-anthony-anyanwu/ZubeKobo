package provider

import (
	"context"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"testing"
	"time"
)

func TestLostReplyRestart(t *testing.T) {
	for _, tc := range []struct {
		scenario     Scenario
		first, final Status
	}{
		{DelayedSuccess, Pending, Success}, {DelayedFailure, Pending, Failed},
		{ImmediateSuccess, Success, Success}, {ImmediateFailure, Failed, Failed},
	} {
		t.Run(string(tc.scenario), func(t *testing.T) {
			ctx := context.Background()
			start := time.Unix(1000, 123)
			now := start
			clock := func() time.Time { return now }
			req := fixture()
			req.Scenario = tc.scenario
			path := filepath.Join(t.TempDir(), "state")
			sim, err := Create(path, clock, 1)
			if err != nil {
				t.Fatal(err)
			}
			defer func() {
				if sim != nil {
					sim.Close()
				}
			}()
			restart := func() {
				t.Helper()
				if err := sim.Close(); err != nil {
					t.Fatal(err)
				}
				sim, err = Open(path, clock, 1)
				if err != nil {
					t.Fatal(err)
				}
			}
			if _, err := sim.Submit(ctx, "original", req); err != nil {
				t.Fatal(err)
			}
			now = start.Add(3 * time.Second)
			restart()
			if got, err := sim.Lookup(ctx, "original"); err != nil || got != tc.first {
				t.Fatalf("restart: %q %v", got, err)
			}
			changed := req
			changed.AmountKobo++
			if _, err := sim.Submit(ctx, "original", changed); !errors.Is(err, ErrConflict) {
				t.Fatalf("conflict: %v", err)
			}
			if _, err := sim.Submit(ctx, "other", req); !errors.Is(err, ErrCapacity) {
				t.Fatalf("capacity: %v", err)
			}
			now = start.Add(5*time.Second - time.Nanosecond)
			if got, err := sim.Submit(ctx, "original", req); err != nil || got != tc.first {
				t.Fatalf("early retry: %q %v", got, err)
			}
			now = start.Add(5 * time.Second)
			if got, err := sim.Lookup(ctx, "original"); err != nil || got != tc.final {
				t.Fatalf("deadline: %q %v", got, err)
			}
			now = start
			restart()
			if got, err := sim.Submit(ctx, "original", req); err != nil || got != tc.final {
				t.Fatalf("terminal replay: %q %v", got, err)
			}
		})
	}
}

func TestStorageFailure(t *testing.T) {
	path := filepath.Join(t.TempDir(), "state")
	if _, err := Open(path, time.Now, 2); err != ErrStorage {
		t.Fatal("missing state accepted")
	}
	sim, err := Create(path, time.Now, 2)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := Create(path, time.Now, 2); err != ErrStorage {
		t.Fatal("overwrote existing state")
	}
	ctx := context.Background()
	if _, err := sim.Submit(ctx, "saved", fixture()); err != nil {
		t.Fatal(err)
	}
	if err := sim.file.Close(); err != nil {
		t.Fatal(err)
	}
	if got, err := sim.Submit(ctx, "new", fixture()); got != "" || err != ErrStorage {
		t.Fatal("acknowledged failed write")
	}
	if _, err := sim.Lookup(ctx, "saved"); err != ErrStorage {
		t.Fatal("continued after uncertain write")
	}
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	for _, bad := range [][]byte{nil, data[:len(data)-1], append(data, data[len(header):]...)} {
		if err := os.WriteFile(path, bad, 0600); err != nil {
			t.Fatal(err)
		}
		if _, err := Open(path, time.Now, 2); err != ErrStorage {
			t.Fatal("accepted damaged or duplicate state")
		}
	}
}

func TestAbruptExit(t *testing.T) {
	start := time.Unix(1000, 0)
	ctx := context.Background()
	if os.Getenv("ZUBEKOBO_RESTART_CHILD") == "1" {
		sim, err := Create("sim.state", func() time.Time { return start }, 1)
		if err != nil {
			t.Fatal(err)
		}
		req := fixture()
		req.Scenario = DelayedSuccess
		if _, err := sim.Submit(ctx, "lost", req); err != nil {
			t.Fatal(err)
		}
		// No Close or deferred cleanup. Only the file crosses the process boundary.
		os.Exit(23)
	}
	exe, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	cmd := exec.CommandContext(ctx, exe, "-test.run=^TestAbruptExit$")
	cmd.Dir = t.TempDir()
	cmd.Env = append(cmd.Environ(), "ZUBEKOBO_RESTART_CHILD=1")
	var exit *exec.ExitError
	if err := cmd.Run(); !errors.As(err, &exit) || exit.ExitCode() != 23 {
		t.Fatalf("unexpected child exit: %v", err)
	}
	now := start.Add(3 * time.Second)
	sim, err := Open(filepath.Join(cmd.Dir, "sim.state"), func() time.Time { return now }, 1)
	if err != nil {
		t.Fatal(err)
	}
	defer sim.Close()
	if got, err := sim.Lookup(ctx, "lost"); err != nil || got != Pending {
		t.Fatalf("after exit: %q %v", got, err)
	}
	now = start.Add(5 * time.Second)
	if got, err := sim.Lookup(ctx, "lost"); err != nil || got != Success {
		t.Fatalf("deadline: %q %v", got, err)
	}
}
