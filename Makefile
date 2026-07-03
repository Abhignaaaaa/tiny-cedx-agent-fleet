.PHONY: install build up down test clean restart logs shell

install:
	npm install

build:
	npm run build

up:
	docker compose up --build -d

down:
	docker compose down

restart:
	docker compose down && docker compose up --build -d

logs:
	docker compose logs -f web

shell:
	docker compose exec web sh

test:
	npm test

clean:
	rm -rf dist node_modules src/ui/dist
