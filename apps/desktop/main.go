package main

import (
	"log"

	"github.com/suj1e/odela/apps/desktop/internal/desktop"
)

func main() {
	if err := desktop.Run(); err != nil {
		log.Fatal(err)
	}
}
