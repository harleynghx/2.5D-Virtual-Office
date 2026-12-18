.PHONY: help install dev typecheck build preview clean

help:
	@echo "2.5D Virtual Office — Available Make Targets:"
	@echo "  make install    Install npm dependencies"
	@echo "  make dev        Start Vite dev server"
	@echo "  make typecheck  Run TypeScript check (tsc --noEmit)"
	@echo "  make build      Typecheck and build production dist/"
	@echo "  make preview    Preview production dist/ locally"
	@echo "  make clean      Remove dist/ and tsconfig.tsbuildinfo"

install:
	npm install

dev:
	npm run dev

typecheck:
	npm run typecheck

build:
	npm run build

preview:
	npm run preview

clean:
	node -e "const fs=require('fs'); for (const p of ['dist','tsconfig.tsbuildinfo']) fs.rmSync(p,{recursive:true,force:true});"
