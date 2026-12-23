.PHONY: help install dev dev-host typecheck build check preview clean status sync pull backup promote deploy

.DEFAULT_GOAL := help

help:
	@echo "2.5D Virtual Office -- Available Make Targets:"
	@echo "  --- Dev and Build ---"
	@echo "  make install    Install npm dependencies"
	@echo "  make dev        Start Vite dev server"
	@echo "  make dev-host   Start Vite dev server on LAN (--host)"
	@echo "  make typecheck  Run TypeScript check (tsc --noEmit)"
	@echo "  make build      Typecheck and build production dist/"
	@echo "  make check      Run typecheck and build (pre-PR check)"
	@echo "  make preview    Preview production dist/ locally"
	@echo "  make clean      Remove dist/ and tsconfig.tsbuildinfo"
	@echo "  --- Git Branch Workflow (main / dev / backup) ---"
	@echo "  make status     Show git branch status and last 5 commits"
	@echo "  make sync       Fetch origin (prune) and list tracking branches"
	@echo "  make pull       Fast-forward pull current branch"
	@echo "  make backup     Snapshot origin/main to backup and push"
	@echo "  make promote    Check, backup main, merge origin/dev into main, push"
	@echo "  --- Deploy ---"
	@echo "  make deploy     Run check and deploy to Vercel production"

install:
	npm install

dev:
	npm run dev

dev-host:
	npm run dev -- --host

typecheck:
	npm run typecheck

build:
	npm run build

check: typecheck build

preview:
	npm run preview

clean:
	node -e "const fs=require('fs'); for (const p of ['dist','tsconfig.tsbuildinfo']) fs.rmSync(p,{recursive:true,force:true});"

status:
	git status -sb
	git log -n 5 --oneline

sync:
	git fetch origin --prune
	git branch -vv

pull:
	git pull --ff-only

backup:
	git fetch origin && git branch -f backup origin/main && git push origin backup

promote: check
	git checkout -- tsconfig.tsbuildinfo
	git fetch origin && git branch -f backup origin/main && git checkout main && git pull --ff-only origin main && git merge origin/dev && git push origin main backup

deploy: check
	npx vercel --prod
