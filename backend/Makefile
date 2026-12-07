.PHONY: run run-server test test-race vet sqlc migrate-up migrate-down migrate-status migrate-create

run:
	go run ./cmd/api

run-server:
	go run ./cmd/server

test:
	go test -v ./...

test-race:
	go test -race ./...

vet:
	go vet ./...

sqlc:
	sqlc generate

migrate-up:
	goose -dir migrations postgres "$$DATABASE_URL" up

migrate-down:
	goose -dir migrations postgres "$$DATABASE_URL" down

migrate-status:
	goose -dir migrations postgres "$$DATABASE_URL" status

migrate-create:
	goose -dir migrations create $(name) sql
