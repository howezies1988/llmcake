.PHONY: build install-hooks tools fmt-check vet test gosec vuln web-lint site-lint web-unit check-deps no-marshal security-audit release-notes-preview verify-fast verify verify-image docker-data compose-up

export GOTOOLCHAIN := go1.27.5
export CGO_ENABLED := 0

VERSION ?= dev
GOSEC_VERSION := v2.31.0
GOVULN_VERSION := v1.11.0
GOBIN := $(CURDIR)/.tools

build:
	mkdir -p bin
	go build -trimpath -ldflags="-s -w -X main.version=$(VERSION)" -o bin/llmcake ./cmd/llmcake
	sh scripts/hook-mcp.sh

install-hooks: build
	sh scripts/install-hooks.sh $(HOOKS_ARGS)

tools:
	mkdir -p $(GOBIN)
	GOBIN=$(GOBIN) go install github.com/securego/gosec/v2/cmd/gosec@$(GOSEC_VERSION)
	GOBIN=$(GOBIN) go install golang.org/x/vuln/cmd/govulncheck@$(GOVULN_VERSION)

fmt-check:
	@out=$$(gofmt -l $$(find . -name '*.go' -not -path './.tools/*' -not -path '*/node_modules/*')); 	if [ -n "$$out" ]; then echo "$$out"; echo "gofmt drift"; exit 1; fi

vet:
	go vet ./...

test:
	go test -race -count=1 -timeout 120s ./...

gosec: tools
	$(GOBIN)/gosec -exclude-dir=node_modules -exclude-dir=.tools ./...

# govulncheck v1.11.0 cannot typecheck the Go 1.27.5 standard library in source mode.
vuln: tools build
	$(GOBIN)/govulncheck -mode=binary bin/llmcake

web-lint:
	@test -d web/node_modules || { echo "web/node_modules is missing. Run npm ci in web/."; exit 1; }
	npm --prefix web run lint
	npm --prefix web audit --audit-level=high

site-lint:
	@test -d site/node_modules || { echo "site/node_modules is missing. Run npm ci in site/."; exit 1; }
	npm --prefix site run lint
	npm --prefix site audit --omit=dev --audit-level=high

web-unit:
	node --test web/src/domain/walk.test.js web/src/domain/walkCycle.test.js web/src/domain/sliceLedger.test.js web/src/domain/controlMode.test.js web/src/domain/redecorate.test.js web/src/adapters/cakeLinks.test.js web/src/adapters/purchaseLinks.test.js web/src/adapters/cakeApi.test.js web/src/adapters/staticStore.test.js web/src/domain/claimReceipt.test.js web/src/domain/bakeryTabs.test.js web/src/domain/displayItems.test.js web/src/room3d/catalogMap.test.js web/src/characters/compatibility.test.js web/src/room3d/assetCatalog.test.js web/src/room3d/lightingPresets.test.js

check-deps:
	sh scripts/check-deps.sh

no-marshal:
	@if grep -R -n --include='*.go' --exclude='*_test.go' --exclude-dir=.tools --exclude-dir=node_modules json.Marshal .; then 		echo "json.Marshal is forbidden outside tests"; exit 1; 	fi

security-audit:
	bash scripts/security-audit.sh

release-notes-preview:
	bash scripts/render-release-notes.sh --dry-run

verify-fast: fmt-check vet test gosec vuln web-lint site-lint web-unit check-deps no-marshal

# Playwright (Chromium only) against llmcake serve. The image scan is verify-image.
verify: verify-fast
	$(MAKE) build
	sh scripts/assemble-web.sh
	cd web && npm exec -- playwright install chromium
	cd web && npm exec -- playwright test --project=chromium

verify-image:
	docker build -t llmcake:local .
	trivy image --severity CRITICAL,HIGH --scanners vuln,secret,misconfig --ignorefile security/trivyignore.yaml --exit-code 1 llmcake:local

docker-data:
	mkdir -p docker-data
	chmod 0700 docker-data

compose-up: docker-data
	env UID=$$(id -u) GID=$$(id -g) docker compose up -d
