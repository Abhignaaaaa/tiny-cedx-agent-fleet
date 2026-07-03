# Use Node.js 20 base image
FROM node:20-alpine AS builder

WORKDIR /usr/src/app

# Copy package configuration
COPY package*.json ./

# Install packages
RUN npm ci

# Copy codebase
COPY tsconfig.json vite.config.ts ./
COPY src/ ./src/

# Compile React frontend and TypeScript backend
RUN npm run build

# Production image
FROM node:20-alpine

WORKDIR /usr/src/app

COPY package*.json ./

# Install production dependencies only
RUN npm ci --only=production

# Copy built code from builder
COPY --from=builder /usr/src/app/dist ./dist
COPY --from=builder /usr/src/app/src/prompts ./src/prompts
COPY --from=builder /usr/src/app/src/transcripts ./src/transcripts

# Create directories for persistence
RUN mkdir -p src/out src/audit

EXPOSE 3000

ENV PORT=3000
ENV NODE_ENV=production

CMD ["npm", "start"]
