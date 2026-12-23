// Command pay runs the local ZubeKobo payment simulator. Synthetic NGN only.
//
//	pay -init -secrets DIR          create the signing key and pinned certificate once
//	pay -secrets DIR -state DIR     serve https://127.0.0.1:8090 until Ctrl+C
package main

import (
	"context"
	"flag"
	"fmt"
	"os"
	"os/signal"

	"zubekobo.local/pay/internal/service"
)

func main() {
	initKeys := flag.Bool("init", false, "create the signing key and TLS certificate, then exit")
	secrets := flag.String("secrets", "", "directory holding the signing key and TLS files")
	state := flag.String("state", "", "directory holding the durable provider journal")
	addr := flag.String("addr", "127.0.0.1:8090", "loopback address to listen on")
	flag.Parse()
	if *secrets == "" {
		fail("-secrets is required")
	}
	if *initKeys {
		if err := service.Init(*secrets); err != nil {
			fail(err.Error())
		}
		fmt.Println("Created a signing key and TLS certificate. Keep the directory private.")
		return
	}
	if *state == "" {
		fail("-state is required")
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()
	err := service.Run(ctx, service.Config{Addr: *addr, SecretsDir: *secrets, StateDir: *state, Capacity: 100000},
		func(bound string) { fmt.Println("ZubeKobo payment simulator | https://" + bound + " | Ctrl+C to stop") })
	if err != nil {
		fail(err.Error())
	}
}

func fail(message string) {
	fmt.Fprintln(os.Stderr, "pay: "+message)
	os.Exit(1)
}
